import "server-only";

import { annulerSessionSasPay, creerSessionSasPay, confirmerSessionSasPay, lireUrlCheckoutSasPay, modeSasPay, saspayEstConfigure } from "@/lib/saspay";
import { createAdminClient } from "@/lib/supabase/admin";

type Fournisseur = "saspay" | "saspay_sandbox";
type Etat = "en_cours" | "confirme" | "echec";
type Commande = {
  id: string;
  ref_checkout: string | null;
  quiz_id: string;
  eleve_id: string | null;
  montant_xof: number;
  fournisseur: Fournisseur;
  etat: Etat;
};
const CHAMPS = "id, ref_checkout, quiz_id, eleve_id, montant_xof, fournisseur, etat";
const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function fournisseurExamen(): Fournisseur {
  // Un accès sandbox n'est jamais accepté sur le site en production.
  return process.env.SASPAY_EXAM_CHECKOUT_MODE === "sandbox" && modeSasPay() === "sandbox" && process.env.VERCEL_ENV !== "production"
    ? "saspay_sandbox" : "saspay";
}

export function examenCheckoutDisponible(prix: number): boolean {
  const mode = modeSasPay();
  return !!mode && mode === process.env.SASPAY_EXAM_CHECKOUT_MODE &&
    (mode === "production" ? process.env.VERCEL_ENV === "production" : process.env.VERCEL_ENV !== "production") && saspayEstConfigure() &&
    // Seul le tarif validé des grands examens est pris en charge.
    (prix === 250 || prix === 200);
}

export async function achatExamenConfirme(eleve: string, examen: string): Promise<boolean> {
  const { data, error } = await createAdminClient().rpc("examen_paiement_acquis", {
    p_eleve: eleve, p_examen: examen, p_fournisseur: fournisseurExamen(),
  });
  return !error && data === true;
}

export async function accesSujetExamen(eleve: string, examen: string): Promise<boolean> {
  const { data, error } = await createAdminClient().rpc("examen_acces_sujet", {
    p_eleve: eleve, p_examen: examen, p_fournisseur: fournisseurExamen(),
  });
  return !error && data === true;
}

async function reconcilier(commande: Commande): Promise<Etat> {
  if (commande.etat !== "en_cours" || !commande.ref_checkout || commande.fournisseur !== fournisseurExamen() ||
      !examenCheckoutDisponible(commande.montant_xof)) return commande.etat;
  const confirmation = await confirmerSessionSasPay(commande.ref_checkout, commande.id);
  if (confirmation.amount !== commande.montant_xof || confirmation.sessionId !== commande.ref_checkout ||
      confirmation.currency !== "XOF" || confirmation.paymentId !== commande.id) throw new Error("MONTANT_EXAMEN_INVALIDE");
  if (confirmation.status === "pending") return "en_cours";
  const etat = confirmation.status === "success" ? "confirme" : "echec";
  const { data, error } = await createAdminClient().rpc("examen_paiement_confirmer", {
    p_commande: commande.id, p_ref: commande.ref_checkout, p_fournisseur: commande.fournisseur,
    p_montant: commande.montant_xof, p_etat: etat, p_transaction: confirmation.transactionId ?? null,
  });
  if (error || data !== true) throw new Error("CONFIRMATION_EXAMEN_IMPOSSIBLE");
  return etat;
}

export async function relireCommandeExamen(payeur: string, identifiant: string) {
  if (!ID.test(identifiant)) return null;
  const { data, error } = await createAdminClient().from("examen_paiements").select(CHAMPS)
    .eq("id", identifiant).eq("payeur_id", payeur).eq("fournisseur", fournisseurExamen()).maybeSingle();
  if (error || !data) return null;
  const c = data as Commande;
  const { data: dates } = await createAdminClient().from("quiz").select("published,ouvre_le,ferme_le").eq("id",c.quiz_id).maybeSingle();
  let etat: Etat;
  try {
    etat = await reconcilier(c);
  } catch {
    // Ne pas annoncer un échec ou un succès si le prestataire n'a pas pu être interrogé.
    etat = "en_cours";
  }
  const ferme = Boolean(dates?.ferme_le && Date.parse(dates.ferme_le) <= Date.now());
  return { examen: c.quiz_id, eleve: c.eleve_id, etat, montant: c.montant_xof, ferme };
}

export async function reconcilierExamensRecents(montant: number | null): Promise<number> {
  // Évite d’interroger cette table tant que le paiement à l’unité est désactivé.
  if (!examenCheckoutDisponible(montant ?? 200)) return 0;
  let q = createAdminClient().from("examen_paiements").select(CHAMPS)
    .eq("fournisseur", fournisseurExamen()).eq("etat", "en_cours").not("ref_checkout", "is", null)
    .gte("cree_le", new Date(Date.now() - 36 * 3600_000).toISOString())
    .order("cree_le", { ascending: false }).limit(8);
  if (montant !== null) q = q.eq("montant_xof", montant);
  const { data, error } = await q;
  if (error || !data) return 0;
  const res = await Promise.allSettled((data as Commande[]).map(reconcilier));
  return res.filter((r) => r.status === "fulfilled" && r.value === "confirme").length;
}

export async function ouvrirPaiementExamen(input: { eleve: string; parent?: string; examen: string; email: string; nom: string; tarifAffiche: number }) {
  const payeur = input.parent ?? input.eleve;
  if (!ID.test(input.examen) || !ID.test(input.eleve) || !ID.test(payeur) || !input.email) return null;
  if (input.tarifAffiche !== 200 && input.tarifAffiche !== 250) return null;
  const admin = createAdminClient();
  const { data: tarif } = await admin.from("quiz").select("prix_unitaire_xof").eq("id", input.examen).maybeSingle();
  if (!tarif || !examenCheckoutDisponible(tarif.prix_unitaire_xof)) return null;
  const { data, error } = await admin.rpc("examen_paiement_reserver_prix", {
    p_payeur: payeur, p_eleve: input.eleve, p_examen: input.examen, p_fournisseur: fournisseurExamen(), p_tarif_affiche: input.tarifAffiche,
  });
  const reservation = data?.[0];
  if (error || !reservation || !examenCheckoutDisponible(reservation.montant)) return null;
  const retourAchat = input.parent ? "/parent/examens/paiement-retour" : "/eleve/examens/paiement-retour";
  const retourExamen = input.parent ? `/parent/examens?enfant=${input.eleve}` : `/eleve/examens/${input.examen}`;
  if (!reservation.commande_id) {
    // Un achat de l’autre payeur peut ouvrir le sujet, mais son reçu n’est pas accessible.
    return reservation.etat_reservation === "confirme" ? retourExamen : null;
  }
  const { data: c } = await admin.from("examen_paiements").select(CHAMPS).eq("id", reservation.commande_id)
    .eq("payeur_id", payeur).eq("eleve_id", input.eleve).eq("quiz_id", input.examen).maybeSingle();
  if (!c) return null;
  if (!reservation.nouveau) {
    if (c.etat === "confirme") return `${retourAchat}?p=${c.id}`;
    if (!c.ref_checkout) return null;
    try {
      const etat = await reconcilier(c as Commande);
      if (etat !== "en_cours") return `${retourAchat}?p=${c.id}`;
      const { data, error } = await admin.rpc("examen_paiement_peut_continuer", { p_commande: c.id, p_payeur: payeur });
      if (error || data !== true) return `${retourAchat}?p=${c.id}`;
      const url = await lireUrlCheckoutSasPay(c.ref_checkout, c.id);
      const encore = await admin.rpc("examen_paiement_peut_continuer", { p_commande: c.id, p_payeur: payeur });
      return !encore.error && encore.data === true ? url : `${retourAchat}?p=${c.id}`;
    } catch {
      return null;
    }
  }
  const continuer = async () => {
    const { data, error } = await admin.rpc("examen_paiement_peut_continuer", { p_commande: c.id, p_payeur: payeur });
    return !error && data === true;
  };
  if (!await continuer()) {
    // Aucune session distante n’a encore été lancée : cette commande peut être remplacée.
    await admin.from("examen_paiements").update({ etat: "echec" }).eq("id",c.id)
      .eq("etat","en_cours").is("ref_checkout",null);
    return null;
  }
  try {
    const session = await creerSessionSasPay({
      paymentId: c.id, amount: c.montant_xof, customerName: input.nom || "Client École Ivoirienne",
      customerEmail: input.email, usage: input.parent ? "examen_parent" : "examen",
    });
    const { data: miseAJour, error: erreur } = await admin.from("examen_paiements")
      .update({ ref_checkout: session.sessionId }).eq("id", c.id).eq("payeur_id", payeur).eq("etat", "en_cours")
      .is("ref_checkout", null).select("id").maybeSingle();
    // Sans rapprochement exact on ne présente jamais une URL à payer ; le dossier reste verrouillé pour examen manuel.
    if (erreur || !miseAJour) return null;
    if (await continuer()) return session.checkoutUrl;
    // Fenêtre fermée pendant l'appel : ne jamais afficher l’URL, mais conserver sa référence pour le rapprochement.
    await annulerSessionSasPay(session.sessionId).catch(() => {});
    return `${retourAchat}?p=${c.id}`;
  } catch {
    // Pas de nouvelle commande en cas de résultat réseau ambigu (risque de double paiement).
    return null;
  }
}
