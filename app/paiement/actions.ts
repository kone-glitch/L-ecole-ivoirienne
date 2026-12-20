"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { modeSasPay, saspayEstConfigure, variablesSasPayManquantes } from "@/lib/saspay";
import { fournisseurSasPay } from "@/lib/paiement-saspay";
import { libererAncienPaiement, ouvrirCheckout, type ResultatPaiement } from "@/lib/paiement-demarrage";
import { lireIdForfait } from "@/lib/abonnements-affichage";
import { prixPourPayeur } from "@/lib/parrainage";
import { normaliserPaysSasPay } from "@/lib/pays-paiement";

export type DemandePaiement = {
  planId: number;
  studentId: string;
  utiliserSolde?: boolean;
  montantAffiche: number;
  country?: string;
};

export async function initierPaiement(input: DemandePaiement): Promise<ResultatPaiement> {
  const planId = lireIdForfait(input?.planId);
  const studentIdParam = typeof input?.studentId === "string" ? input.studentId.trim() : "";
  const country = normaliserPaysSasPay(input?.country);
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

  // Le montant facturé reste calculé côté serveur. Le montant vu par le client
  // sert uniquement à détecter un récapitulatif devenu obsolète.
  let montant = plan.price_xof;
  try {
    montant = (await prixPourPayeur(plan.price_xof, plan.tier, user.id, studentId)).prix;
  } catch (cause) {
    console.error("[paiement] Lecture de la réduction impossible", cause instanceof Error ? cause.message : "ERREUR");
  }

  if (input?.montantAffiche !== montant) {
    return error("Le montant a changé depuis le récapitulatif. Actualise la page avant de continuer.");
  }

  const fournisseur = fournisseurSasPay();
  if (!modeSasPay() || !fournisseur || !saspayEstConfigure()) {
    console.error("[paiement] Configuration SasPay incomplète", variablesSasPayManquantes().join(", ") || "SASPAY_MODE");
    return error("Le paiement est temporairement indisponible. Réessaie plus tard.");
  }

  const utiliserSolde = input?.utiliserSolde === true;
  const ancien = await libererAncienPaiement(user.id, fournisseur, (p) =>
    p.plan_id === plan.id && p.student_id === studentId &&
    p.amount_xof + p.credit_xof === montant && (p.credit_xof > 0) === utiliserSolde);
  if (ancien) return ancien;

  const { data: cree, error: creationErreur } = await createAdminClient().rpc("paiement_general_creer", {
    p_payeur: user.id,
    p_student: studentId,
    p_plan: plan.id,
    p_montant: montant,
    p_utiliser_solde: utiliserSolde,
    p_provider: fournisseur,
  });
  const paiement = cree as { paiement: string; montant: number } | null;
  if (creationErreur || !paiement) {
    console.error("[paiement] Création du paiement impossible", creationErreur?.code ?? "ERREUR");
    return error("Le paiement n’a pas pu démarrer. Réessaie dans quelques instants.");
  }
  return ouvrirCheckout(paiement.paiement, paiement.montant, profil?.full_name ?? "", user.email, country);
}
