"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  creerPaiementSoftPaySasPay,
  lireMoyensPaiementSasPay,
  modeSasPay,
  saspayEstConfigure,
  variablesSasPayManquantes,
} from "@/lib/saspay";
import { lireIdForfait } from "@/lib/abonnements-affichage";

export type DemandePaiementSoftPay = {
  planId: number;
  studentId: string;
  network: string;
  phone: string;
  firstName?: string;
  lastName?: string;
  otp?: string;
};

export type ResultatPaiementSoftPay =
  | { ok: true; url: string }
  | { ok: false; error: string };

function telephoneIvoirien(value: string): string | null {
  const compact = value.trim().replace(/[\s().-]/g, "");
  if (/^\+225(?:01|05|07)\d{8}$/.test(compact)) return compact;
  if (/^(?:01|05|07)\d{8}$/.test(compact)) return `+225${compact}`;
  return null;
}

function nomSecurise(value: string | undefined, maximum = 80): string {
  return (value ?? "").trim().replace(/[<>\u0000-\u001f]/g, "").slice(0, maximum);
}

export async function initierPaiementSoftPay(input: DemandePaiementSoftPay): Promise<ResultatPaiementSoftPay> {
  const planId = lireIdForfait(input?.planId);
  const studentIdParam = typeof input?.studentId === "string" ? input.studentId.trim() : "";
  const network = typeof input?.network === "string" ? input.network.trim() : "";
  const phone = telephoneIvoirien(typeof input?.phone === "string" ? input.phone : "");
  const firstNameInput = nomSecurise(input?.firstName);
  const lastNameInput = nomSecurise(input?.lastName);
  const otp = typeof input?.otp === "string" ? input.otp.trim() : "";
  const error = (message: string): ResultatPaiementSoftPay => ({ ok: false, error: message });

  if (!planId) return error("Le forfait choisi est invalide. Reviens aux offres et réessaie.");
  if (!phone) return error("Saisis un numéro ivoirien valide à 10 chiffres, par exemple 0700000000.");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return error("Connecte-toi avec une adresse e-mail avant de payer.");

  const { data: profil } = await supabase
    .from("profiles")
    .select("role, full_name")
    .eq("id", user.id)
    .maybeSingle();
  let studentId: string;
  let retour = "/eleve/offres";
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
    retour = `/parent/offres?enfant=${encodeURIComponent(enfant.id)}`;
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

  const mode = modeSasPay();
  if (!mode || !saspayEstConfigure()) {
    const missing = variablesSasPayManquantes();
    console.error("[paiement] Configuration SasPay incomplète", missing.join(", ") || "SASPAY_MODE");
    return error("Le paiement est temporairement indisponible. Réessaie plus tard.");
  }

  let moyen: Awaited<ReturnType<typeof lireMoyensPaiementSasPay>>[number] | undefined;
  try {
    moyen = (await lireMoyensPaiementSasPay("CI")).find((item) => item.code === network);
  } catch (cause) {
    console.error("[paiement] Vérification du réseau SasPay impossible", cause instanceof Error ? cause.message : "ERREUR");
    return error("Impossible de vérifier ce moyen de paiement. Réessaie dans quelques instants.");
  }
  if (!moyen) return error("Ce moyen de paiement n’est plus disponible. Actualise la page et choisis-en un autre.");
  if (moyen.otpRequired && !/^\d{4,8}$/.test(otp)) {
    return error(moyen.otpInstructions || "Saisis le code de prépaiement demandé par cet opérateur.");
  }

  const admin = createAdminClient();
  const fournisseur = mode === "sandbox" ? "saspay_sandbox" : "saspay";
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
    if (enCours.plan_id === plan.id && enCours.student_id === studentId && enCours.provider_ref) {
      return { ok: true, url: `/paiement/retour?p=${encodeURIComponent(enCours.id)}` };
    }
    return error("Un autre paiement est déjà en attente. Vérifie son statut avant d’en démarrer un nouveau.");
  }

  const { data: paiement, error: insertionErreur } = await admin
    .from("payments")
    .insert({
      parent_id: user.id,
      student_id: studentId,
      payment_method: `saspay_softpay:${network}`,
      plan_id: plan.id,
      provider: fournisseur,
      amount_xof: plan.price_xof,
      status: "pending",
    })
    .select("id")
    .single();
  if (insertionErreur || !paiement) {
    console.error("[paiement] Création du paiement impossible", insertionErreur?.code ?? "ERREUR");
    return error("Le paiement n’a pas pu démarrer. Réessaie dans quelques instants.");
  }

  const morceauxNom = (profil?.full_name ?? "").trim().split(/\s+/).filter(Boolean);
  const firstName = firstNameInput || morceauxNom[0] || "Client";
  const lastName = lastNameInput || morceauxNom.slice(1).join(" ") || "École Ivoirienne";
  try {
    const session = await creerPaiementSoftPaySasPay({
      paymentId: paiement.id,
      amount: plan.price_xof,
      network,
      customer: { email: user.email, firstName, lastName, phone },
      ...(moyen.otpRequired ? { otp } : {}),
    });
    const { error: referenceErreur } = await admin
      .from("payments")
      .update({ provider_ref: session.paymentRef })
      .eq("id", paiement.id)
      .eq("parent_id", user.id)
      .eq("status", "pending");
    if (referenceErreur) {
      // Signed webhooks can still correlate this initiation through metadata.payment_id.
      console.error("[paiement] Référence SoftPay non enregistrée", referenceErreur.code);
    }
    return {
      ok: true,
      url: session.checkoutUrl ?? `/paiement/retour?p=${encodeURIComponent(paiement.id)}`,
    };
  } catch (cause) {
    const code = cause instanceof Error ? cause.message : "ERREUR";
    console.error("[paiement] Création SoftPay impossible", code);
    if (code === "SASPAY_RESEAU") {
      // The provider may have accepted the request before the connection timed out.
      return { ok: true, url: `/paiement/retour?p=${encodeURIComponent(paiement.id)}` };
    }
    await admin.from("payments").update({ status: "failed" }).eq("id", paiement.id).eq("status", "pending");
    const message = code === "SASPAY_HTTP_401" || code === "SASPAY_HTTP_403"
      ? "SasPay a refusé l’accès au moyen choisi. Réessaie plus tard ou contacte le support."
      : code === "SASPAY_HTTP_400" || code === "SASPAY_PARAMETRES_INVALIDES" || code === "SASPAY_CLIENT_INVALIDE"
        ? "SasPay a refusé les informations du paiement. Vérifie le numéro et réessaie."
        : "Le paiement n’a pas pu démarrer. Vérifie le numéro et réessaie.";
    return error(message);
  }
}
