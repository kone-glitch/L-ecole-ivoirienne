import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { annulerSessionSasPay, creerSessionSasPay, lireUrlCheckoutSasPay } from "@/lib/saspay";
import { libererPaiementEnAttente } from "@/lib/paiement-saspay";
import type { PaysSasPayCode } from "@/lib/pays-paiement";

export type ResultatPaiement = { ok: true; url: string } | { ok: false; error: string };
type PaiementEnCours = { id: string; plan_id: number | null; student_id: string | null; amount_xof: number; credit_xof: number };

const refus = (error: string): ResultatPaiement => ({ ok: false, error });

/** Un seul paiement ouvert par payeur : reprend le même, ou clôt l'ancien. null : la voie est libre. */
export async function libererAncienPaiement(
  userId: string,
  fournisseur: string,
  identique: (p: PaiementEnCours) => boolean,
): Promise<ResultatPaiement | null> {
  const { data: enCours, error } = await createAdminClient()
    .from("payments")
    .select("id, plan_id, student_id, provider_ref, payment_method, amount_xof, credit_xof")
    .eq("parent_id", userId)
    .eq("provider", fournisseur)
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return refus("Impossible de vérifier les paiements en attente. Réessaie.");
  if (!enCours) return null;

  if (identique(enCours) && enCours.provider_ref && enCours.payment_method === "saspay_checkout") {
    try {
      return { ok: true, url: await lireUrlCheckoutSasPay(enCours.provider_ref, enCours.id) };
    } catch {
      // Session expirée ou illisible : on la libère et on en ouvre une nouvelle.
    }
  }
  try {
    const statut = await libererPaiementEnAttente(enCours.id);
    if (statut === "success") return { ok: true, url: `/paiement/retour?p=${encodeURIComponent(enCours.id)}` };
    if (statut === "pending") return refus("Un paiement précédent est encore en cours de confirmation. Réessaie dans quelques minutes.");
    return null;
  } catch (cause) {
    console.error("[paiement] Libération du paiement en attente impossible", cause instanceof Error ? cause.message : "ERREUR");
    return refus("Un paiement précédent est encore en cours de vérification. Réessaie dans quelques instants.");
  }
}

/** Ouvre la page de règlement. En cas d'échec, le paiement est clos et le solde réservé est rendu. */
export async function ouvrirCheckout(
  paiementId: string,
  montant: number,
  nom: string,
  email: string,
  country: PaysSasPayCode = "CI",
): Promise<ResultatPaiement> {
  const admin = createAdminClient();
  const clore = () => admin.from("payments").update({ status: "failed" }).eq("id", paiementId).eq("status", "pending");
  try {
    const session = await creerSessionSasPay({
      paymentId: paiementId,
      amount: montant,
      customerName: nom.trim() || "Client École Ivoirienne",
      customerEmail: email,
      country,
    });
    const { error } = await admin
      .from("payments")
      .update({ provider_ref: session.sessionId })
      .eq("id", paiementId)
      .eq("status", "pending");
    if (error) {
      // Sans référence, le paiement ne pourrait pas être rapproché : on n'envoie pas le client payer.
      console.error("[paiement] Référence SasPay non enregistrée", error.code);
      try {
        await annulerSessionSasPay(session.sessionId);
      } catch {
        // La session expirera d'elle-même côté SasPay.
      }
      await clore();
      return refus("Le paiement n’a pas pu démarrer. Réessaie dans quelques instants.");
    }
    return { ok: true, url: session.checkoutUrl };
  } catch (cause) {
    const code = cause instanceof Error ? cause.message : "ERREUR";
    console.error("[paiement] Création du checkout SasPay impossible", code);
    // Aucune session enregistrée : rien ne peut être réglé sur ce paiement, on le clôt.
    await clore();
    return refus(code === "SASPAY_HTTP_401" || code === "SASPAY_HTTP_403"
      ? "Le paiement est temporairement indisponible. Réessaie plus tard ou contacte le support."
      : "Le paiement n’a pas pu démarrer. Réessaie dans quelques instants.");
  }
}
