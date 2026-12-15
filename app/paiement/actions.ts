"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  annulerSessionSasPay,
  creerSessionSasPay,
  lireUrlCheckoutSasPay,
  modeSasPay,
  saspayEstConfigure,
  variablesSasPayManquantes,
} from "@/lib/saspay";
import { fournisseurSasPay, libererPaiementEnAttente } from "@/lib/paiement-saspay";
import { lireIdForfait } from "@/lib/abonnements-affichage";
import { prixPourPayeur } from "@/lib/parrainage";

export type DemandePaiement = {
  planId: number;
  studentId: string;
};

export type ResultatPaiement =
  | { ok: true; url: string }
  | { ok: false; error: string };

export async function initierPaiement(input: DemandePaiement): Promise<ResultatPaiement> {
  const planId = lireIdForfait(input?.planId);
  const studentIdParam = typeof input?.studentId === "string" ? input.studentId.trim() : "";
  const error = (message: string): ResultatPaiement => ({ ok: false, error: message });

  if (!planId) return error("Le forfait choisi est invalide. Reviens aux offres et réessaie.");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return error("Connecte-toi avec une adresse e-mail avant de payer.");

  const { data: profil } = await supabase
    .from("profiles")
    .select("role, full_name")
    .eq("id", user.id)
    .maybeSingle();
  let studentId: string;
  if (profil?.role === "parent") {
    const { data: enfant } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", studentIdParam)
      .eq("parent_id", user.id)
      .eq("role", "student")
      .maybeSingle();
    if (!enfant) return error("Choisis un enfant lié à ton compte parent.");
    studentId = enfant.id;
  } else if (profil?.role === "student") {
    studentId = user.id;
  } else {
    return error("Le compte connecté ne peut pas souscrire à cette offre.");
  }

  const { data: plan } = await supabase
    .from("plans")
    .select("id, tier, price_xof")
    .eq("id", planId)
    .eq("active", true)
    .in("tier", ["standard", "premium"])
    .maybeSingle();
  if (!plan || !Number.isSafeInteger(plan.price_xof) || plan.price_xof < 200) {
    return error("Cette offre n’est plus disponible. Actualise la page des offres.");
  }

  // Prix facturé calculé ici, jamais transmis par le navigateur
  let montant = plan.price_xof;
  try {
    montant = (await prixPourPayeur(plan.price_xof, plan.tier, user.id, studentId)).prix;
  } catch (cause) {
    console.error("[paiement] Lecture de la réduction impossible", cause instanceof Error ? cause.message : "ERREUR");
  }

  const fournisseur = fournisseurSasPay();
  if (!modeSasPay() || !fournisseur || !saspayEstConfigure()) {
    console.error("[paiement] Configuration SasPay incomplète", variablesSasPayManquantes().join(", ") || "SASPAY_MODE");
    return error("Le paiement est temporairement indisponible. Réessaie plus tard.");
  }

  const admin = createAdminClient();
  const { data: enCours, error: lectureErreur } = await admin
    .from("payments")
    .select("id, plan_id, student_id, provider_ref, payment_method")
    .eq("parent_id", user.id)
    .eq("provider", fournisseur)
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lectureErreur) return error("Impossible de vérifier les paiements en attente. Réessaie.");
  if (enCours) {
    // Même offre, même enfant : on renvoie vers la page de règlement déjà ouverte.
    if (
      enCours.plan_id === plan.id &&
      enCours.student_id === studentId &&
      enCours.provider_ref &&
      enCours.payment_method === "saspay_checkout"
    ) {
      try {
        return { ok: true, url: await lireUrlCheckoutSasPay(enCours.provider_ref, enCours.id) };
      } catch {
        // Session expirée ou illisible : on la libère et on en ouvre une nouvelle.
      }
    }
    try {
      const statut = await libererPaiementEnAttente(enCours.id);
      if (statut === "success") {
        return { ok: true, url: `/paiement/retour?p=${encodeURIComponent(enCours.id)}` };
      }
      if (statut === "pending") {
        return error("Un paiement précédent est encore en cours de confirmation. Réessaie dans quelques minutes.");
      }
    } catch (cause) {
      console.error("[paiement] Libération du paiement en attente impossible", cause instanceof Error ? cause.message : "ERREUR");
      return error("Un paiement précédent est encore en cours de vérification. Réessaie dans quelques instants.");
    }
  }

  const { data: paiement, error: insertionErreur } = await admin
    .from("payments")
    .insert({
      parent_id: user.id,
      student_id: studentId,
      payment_method: "saspay_checkout",
      plan_id: plan.id,
      provider: fournisseur,
      amount_xof: montant,
      status: "pending",
    })
    .select("id")
    .single();
  if (insertionErreur || !paiement) {
    console.error("[paiement] Création du paiement impossible", insertionErreur?.code ?? "ERREUR");
    return error("Le paiement n’a pas pu démarrer. Réessaie dans quelques instants.");
  }

  try {
    const session = await creerSessionSasPay({
      paymentId: paiement.id,
      amount: montant,
      customerName: (profil?.full_name ?? "").trim() || "Client École Ivoirienne",
      customerEmail: user.email,
    });
    const { error: referenceErreur } = await admin
      .from("payments")
      .update({ provider_ref: session.sessionId })
      .eq("id", paiement.id)
      .eq("status", "pending");
    if (referenceErreur) {
      // Sans référence, le paiement ne pourrait pas être rapproché : on n'envoie pas le client payer.
      console.error("[paiement] Référence SasPay non enregistrée", referenceErreur.code);
      await annulerSansErreur(session.sessionId);
      await admin.from("payments").update({ status: "failed" }).eq("id", paiement.id).eq("status", "pending");
      return error("Le paiement n’a pas pu démarrer. Réessaie dans quelques instants.");
    }
    return { ok: true, url: session.checkoutUrl };
  } catch (cause) {
    const code = cause instanceof Error ? cause.message : "ERREUR";
    console.error("[paiement] Création du checkout SasPay impossible", code);
    // Aucune session enregistrée : rien ne peut être réglé sur ce paiement, on le clôt.
    await admin.from("payments").update({ status: "failed" }).eq("id", paiement.id).eq("status", "pending");
    const message = code === "SASPAY_HTTP_401" || code === "SASPAY_HTTP_403"
      ? "Le paiement est temporairement indisponible. Réessaie plus tard ou contacte le support."
      : "Le paiement n’a pas pu démarrer. Réessaie dans quelques instants.";
    return error(message);
  }
}

async function annulerSansErreur(sessionId: string) {
  try {
    await annulerSessionSasPay(sessionId);
  } catch {
    // La session expirera d'elle-même côté SasPay.
  }
}
