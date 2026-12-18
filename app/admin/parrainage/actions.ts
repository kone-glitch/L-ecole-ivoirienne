"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { normaliserTelephone } from "@/lib/telephone";
import { OPERATEURS } from "@/lib/parrainage";

function retour(message: string, ok = false): never {
  redirect(`/admin/parrainage?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

function nombre(formData: FormData, cle: string, min: number, max: number, libelle: string): number {
  const brut = String(formData.get(cle) ?? "").replace(",", ".").trim();
  const valeur = brut === "" ? 0 : Number(brut);
  if (!Number.isFinite(valeur) || valeur < min || valeur > max) retour(`${libelle} : entre ${min} et ${max}.`);
  return valeur;
}

function fini(chemin = "/admin/parrainage") {
  revalidatePath(chemin);
  revalidatePath("/eleve/parrainage");
  revalidatePath("/parent/parrainage");
  revalidatePath("/candidat/parrainage");
}

// La mutation et sa trace sont écrites ensemble par PostgreSQL.
async function actionParrainage(
  actor: string, action: string, target: string | null, values: Record<string, unknown> = {},
) {
  const { data, error } = await createAdminClient().rpc("admin_referral_action", {
    p_actor: actor, p_action: action, p_target: target, p_values: values,
  });
  if (error) {
    console.error("[parrainage] Opération administrative impossible", error.code);
    return "ERROR";
  }
  return data as string;
}

export async function enregistrerReglagesGeneraux(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const limites = formData.has("max_payout_xof") ? {
    max_payout_xof: Math.round(nombre(formData, "max_payout_xof", 0, 1_000_000, "Retrait maximum")) || null,
    max_commission_xof: Math.round(nombre(formData, "max_commission_xof", 0, 1_000_000, "Plafond par commission")) || null,
    premier_paiement_seulement: formData.get("premier_paiement_seulement") === "on",
    retraits_ouverts: formData.get("retraits_ouverts") === "on",
  } : {};
  const valeurs = {
    enabled: formData.get("enabled") === "on",
    hold_days: Math.round(nombre(formData, "hold_days", 0, 60, "Délai d’attente (jours)")),
    min_payout_xof: Math.round(nombre(formData, "min_payout_xof", 0, 1_000_000, "Retrait minimum")),
    withdrawal_fee_pct: nombre(formData, "withdrawal_fee_pct", 0, 50, "Frais de retrait (%)"),
    updated_at: new Date().toISOString(),
    ...limites,
  };
  if ("max_payout_xof" in valeurs && valeurs.max_payout_xof && valeurs.max_payout_xof < valeurs.min_payout_xof)
    retour("Le retrait maximum doit dépasser le minimum.");
  if (await actionParrainage(acces.userId, "referral.config.updated", null, valeurs) !== "ok")
    retour("Réglages non enregistrés.");
  fini();
  retour("Réglages du parrainage enregistrés.", true);
}

export async function enregistrerMoyensRetrait(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const choix = [...new Set(formData.getAll("withdrawal_operator").map(String))];
  if (choix.some((code) => !Object.hasOwn(OPERATEURS, code))) retour("Moyen de retrait invalide.");
  const { data, error } = await createAdminClient().rpc("admin_referral_withdrawal_operators", {
    p_actor: acces.userId,
    p_operators: choix,
  });
  if (error || data !== "ok") retour("Les moyens de retrait n’ont pas pu être enregistrés.");
  fini();
  retour("Moyens de retrait enregistrés.", true);
}

export async function enregistrerTauxOffre(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const tier = String(formData.get("tier") ?? "");
  if (tier !== "standard" && tier !== "premium" && tier !== "special") retour("Offre invalide.");
  const date = (cle: string) => String(formData.get(cle) ?? "") || null;
  const promo = String(formData.get("promo_pct") ?? "").trim() !== "";
  if (promo && (!date("promo_debut") || !date("promo_fin") || date("promo_fin")! < date("promo_debut")!))
    retour("Promotion : indiquez le taux, la date de début et la date de fin.");
  const conditions = formData.has("promo_pct") ? {
    eligible: formData.get("eligible") === "on",
    promo_pct: promo ? nombre(formData, "promo_pct", 0, 90, "Promotion (%)") : null,
    promo_debut: promo ? date("promo_debut") : null,
    promo_fin: promo ? date("promo_fin") : null,
  } : {};
  const valeurs = {
    commission_pct: nombre(formData, "commission_pct", 0, 90, "Commission (%)"),
    commission_fixed_xof: Math.round(nombre(formData, "commission_fixed_xof", 0, 1_000_000, "Commission fixe")),
    invitee_discount_pct: nombre(formData, "invitee_discount_pct", 0, 50, "Réduction invité (%)"),
    updated_at: new Date().toISOString(),
    ...conditions,
  };
  if (await actionParrainage(acces.userId, "referral.rates.updated", tier, valeurs) !== "ok")
    retour("Taux non enregistrés.");
  fini();
  retour(`Taux ${{ standard: "Standard", premium: "Premium", special: "LEI Spécial" }[tier]} enregistrés.`, true);
}

export async function modifierParrain(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const userId = String(formData.get("user_id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(userId)) retour("Parrain introuvable.");
  const tauxBrut = String(formData.get("custom_pct") ?? "").trim();
  const custom_pct = tauxBrut === "" ? null : nombre(formData, "custom_pct", 0, 90, "Taux spécial (%)");
  const operateur = String(formData.get("operator") ?? "");
  const telephoneBrut = String(formData.get("phone") ?? "").trim();
  const telephone = telephoneBrut ? normaliserTelephone(telephoneBrut) : null;
  if (telephoneBrut && !telephone) retour("Numéro de retrait invalide (10 chiffres).");
  if (operateur && !(operateur in OPERATEURS)) retour("Opérateur invalide.");
  const titulaire = String(formData.get("holder") ?? "").trim() || null;

  const valeurs = {
    custom_pct,
    active: formData.get("active") === "on",
    payout_operator: operateur || null,
    payout_phone: telephone,
    payout_name: titulaire,
  };
  if (await actionParrainage(acces.userId, "referral.referrer.updated", userId, valeurs) !== "ok")
    retour("Parrain non modifié.");
  fini();
  retour("Parrain mis à jour.", true);
}

export async function traiterRetrait(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const id = Number(formData.get("id"));
  const paye = formData.get("decision") === "paid";
  const note = String(formData.get("note") ?? "").trim();
  if (!Number.isSafeInteger(id) || id <= 0) retour("Retrait introuvable.");
  const resultat = await actionParrainage(acces.userId,
    paye ? "referral.withdrawal.paid" : "referral.withdrawal.rejected", String(id), { note });
  if (resultat !== "ok") retour(resultat === "ALREADY_PROCESSED" ? "Ce retrait a déjà été traité."
    : resultat === "PROOF_REQUIRED" ? "Indiquez la référence de l’envoi avant de valider."
    : resultat === "FORBIDDEN" ? "Vous ne pouvez pas valider votre propre retrait." : "Retrait non traité.");
  fini();
  retour(paye ? "Retrait marqué comme payé." : "Retrait refusé : le montant redevient disponible pour le parrain.", true);
}

export async function annulerCommission(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const id = Number(formData.get("id"));
  if (!Number.isSafeInteger(id) || id <= 0) retour("Commission introuvable.");
  if (await actionParrainage(acces.userId, "referral.commission.cancelled", String(id)) !== "ok")
    retour("Commission non annulée.");
  fini();
  retour("Commission annulée.", true);
}
