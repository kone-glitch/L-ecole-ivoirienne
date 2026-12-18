"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normaliserTelephone } from "@/lib/telephone";
import { libererPaiementEnAttente } from "@/lib/paiement-saspay";
import { codeDuParrain, OPERATEURS, peutRecevoirArgent } from "@/lib/parrainage";

async function compte(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  const { data: profil } = await createAdminClient()
    .from("profiles")
    .select("id, role, full_name, parent_id, phone")
    .eq("id", user.id)
    .maybeSingle();
  if (!profil || (profil.role !== "student" && profil.role !== "parent")) redirect("/connexion");
  const base = formData.get("espace") === "candidat" ? "/candidat/parrainage"
    : profil.role === "student" ? "/eleve/parrainage" : "/parent/parrainage";
  const retour = (cle: "ok" | "erreur", message: string): never =>
    redirect(`${base}?${cle}=${encodeURIComponent(message)}`);
  return { profil, base, retour };
}

export async function enregistrerCompteRetrait(formData: FormData) {
  const { profil, base, retour } = await compte(formData);
  if (!peutRecevoirArgent(profil)) {
    retour("erreur", "Le retrait en argent demande un compte parent rattaché. Tu peux convertir ton solde en abonnement.");
  }
  const operateur = String(formData.get("operator") ?? "");
  const telephone = normaliserTelephone(String(formData.get("phone") ?? ""));
  const titulaire = String(formData.get("holder") ?? "").trim().replace(/\s+/g, " ");
  if (!Object.hasOwn(OPERATEURS, operateur)) retour("erreur", "Choisis ton opérateur Mobile Money.");
  const { data: reglages } = await createAdminClient()
    .from("referral_config").select("withdrawal_operators").eq("singleton", true).maybeSingle();
  if (!reglages?.withdrawal_operators?.includes(operateur))
    retour("erreur", "Ce moyen de retrait n’est plus proposé. Choisis un opérateur disponible.");
  if (!telephone) retour("erreur", "Écris le numéro Mobile Money à 10 chiffres, par exemple 07 00 00 00 00.");
  if (titulaire.length < 2 || titulaire.length > 80) retour("erreur", "Écris le nom du titulaire du compte.");

  await codeDuParrain(profil.id, profil.full_name);
  const { error } = await createAdminClient()
    .from("referrers")
    .update({ payout_mode: "money", payout_operator: operateur, payout_phone: telephone, payout_name: titulaire })
    .eq("user_id", profil.id);
  if (error) retour("erreur", "Ton compte de retrait n’a pas pu être enregistré. Réessaie.");
  revalidatePath(base);
  retour("ok", "Compte de retrait enregistré.");
}

export async function demanderRetrait(formData: FormData) {
  const { profil, base, retour } = await compte(formData);
  if (!peutRecevoirArgent(profil)) retour("erreur", "Le retrait en argent demande un compte parent rattaché.");
  const montant = Math.floor(Number(String(formData.get("amount") ?? "").replace(/\s/g, "")));
  if (!Number.isSafeInteger(montant) || montant <= 0) retour("erreur", "Indique le montant à retirer.");

  const { data, error } = await createAdminClient().rpc("referral_request_withdrawal", {
    p_referrer: profil.id,
    p_amount: montant,
  });
  if (error) {
    console.error("[parrainage] Demande de retrait impossible", error.code);
    retour("erreur", "La demande n’a pas abouti. Réessaie plus tard.");
  }
  const messages: Record<string, string> = {
    OPERATOR_DISABLED: "Ce moyen de retrait n’est plus proposé. Choisis un opérateur disponible.",
    NO_ACCOUNT: "Enregistre d’abord ton compte de retrait.",
    BELOW_MINIMUM: "Ce montant est sous le minimum de retrait.",
    ALREADY_OPEN: "Tu as déjà une demande de retrait en cours de traitement.",
    INSUFFICIENT_BALANCE: "Ton solde disponible ne suffit pas.",
    REFERRER_NOT_FOUND: "Ton parrainage est suspendu.",
    CLOSED: "Les retraits en argent ne sont pas ouverts pour le moment.",
    GUARDIAN_REQUIRED: "Le retrait en argent demande un compte parent rattaché.",
    ABOVE_MAXIMUM: "Ce montant dépasse le maximum de retrait.",
  };
  if (data !== "ok") retour("erreur", messages[String(data)] ?? "La demande n’a pas abouti.");
  revalidatePath(base);
  retour("ok", "Demande de retrait envoyée. L’École Ivoirienne t’enverra l’argent sur ton compte.");
}

// Abandonne le paiement commencé : s'il a en fait été réglé, l'abonnement est activé à la place.
export async function rendreSoldeReserve(formData: FormData) {
  const { profil, base, retour } = await compte(formData);
  const { data } = await createAdminClient()
    .from("payments").select("id").eq("parent_id", profil.id).eq("status", "pending").gt("credit_xof", 0);
  let attente = false;
  for (const { id } of data ?? []) {
    try {
      if ((await libererPaiementEnAttente(id)) === "pending") attente = true;
    } catch (cause) {
      console.error("[parrainage] Libération impossible", cause instanceof Error ? cause.message : "ERREUR");
      attente = true;
    }
  }
  revalidatePath(base);
  if (attente) retour("erreur", "Ce paiement est encore en vérification. Réessaie dans quelques minutes.");
  retour("ok", "C’est fait. Ton solde est à jour.");
}

export async function convertirEnAbonnement(formData: FormData) {
  const { profil, base, retour } = await compte(formData);
  const planId = Number(formData.get("plan_id"));
  if (!Number.isInteger(planId) || planId <= 0) retour("erreur", "Choisis une offre.");

  let eleve = profil.id;
  if (profil.role === "parent") {
    const choisi = String(formData.get("student_id") ?? "");
    const { data: enfant } = await createAdminClient()
      .from("profiles")
      .select("id")
      .eq("id", choisi)
      .eq("parent_id", profil.id)
      .eq("role", "student")
      .maybeSingle();
    if (!enfant) retour("erreur", "Choisis l’enfant qui recevra l’abonnement.");
    eleve = enfant!.id;
  }

  const { data, error } = await createAdminClient().rpc("referral_redeem_credit", {
    p_referrer: profil.id,
    p_plan: planId,
    p_student: eleve,
  });
  if (error) {
    console.error("[parrainage] Conversion impossible", error.code);
    retour("erreur", "La conversion n’a pas abouti. Réessaie plus tard.");
  }
  if (data === "INSUFFICIENT_BALANCE") retour("erreur", "Ton solde disponible ne suffit pas pour cette offre.");
  if (data !== "ok") retour("erreur", "Cette offre n’est pas disponible pour la conversion.");

  revalidatePath(base);
  retour("ok", "C’est fait : l’abonnement est activé grâce à tes invitations.");
}
