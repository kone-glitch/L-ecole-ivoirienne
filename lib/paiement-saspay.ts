import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { annulerSessionSasPay, confirmerSessionSasPay, modeSasPay } from "@/lib/saspay";

export type StatutPaiement = "pending" | "success" | "failed";

type LignePaiement = {
  id: string;
  provider: string;
  provider_ref: string | null;
  amount_xof: number;
  status: string;
  payment_method: string | null;
};

const COLONNES = "id, provider, provider_ref, amount_xof, status, payment_method";

/** Fournisseur enregistré en base selon le mode : le sandbox n'active jamais d'abonnement. */
export function fournisseurSasPay(): "saspay" | "saspay_sandbox" | null {
  const mode = modeSasPay();
  return mode === "production" ? "saspay" : mode === "sandbox" ? "saspay_sandbox" : null;
}

function estCheckoutHeberge(paiement: LignePaiement): boolean {
  return !paiement.payment_method || paiement.payment_method === "saspay_checkout";
}

/**
 * Relit l'état réel du paiement auprès de SasPay, puis l'applique en base.
 * Idempotent : peut être appelé par la page de retour comme par le webhook.
 * L'activation passe toujours par la fonction SQL réservée à service_role.
 */
export async function reconcilierPaiementSasPay(paymentId: string): Promise<StatutPaiement> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("payments")
    .select(COLONNES)
    .eq("id", paymentId)
    .in("provider", ["saspay", "saspay_sandbox"])
    .maybeSingle();
  if (error) throw new Error("PAIEMENT_LECTURE");
  const paiement = data as LignePaiement | null;
  if (!paiement) throw new Error("PAIEMENT_INTROUVABLE");
  if (paiement.status === "success" || paiement.status === "failed") return paiement.status;
  // Les anciens paiements SoftPay restent confiés au webhook ; seuls les checkouts sont relus ici.
  if (!paiement.provider_ref || !estCheckoutHeberge(paiement)) return "pending";

  const facture = await confirmerSessionSasPay(paiement.provider_ref, paiement.id);
  if (facture.amount !== paiement.amount_xof || facture.currency !== "XOF") {
    throw new Error("SASPAY_MONTANT_INCOHERENT");
  }
  if (facture.status === "pending") return "pending";

  if (paiement.provider === "saspay_sandbox") {
    // Test : on reflète l'issue pour libérer le payeur, sans jamais activer d'abonnement.
    await admin.from("payments").update({ status: facture.status }).eq("id", paiement.id).eq("status", "pending");
    return facture.status;
  }

  const { data: resultat, error: erreurRpc } = await admin.rpc("process_saspay_payment_webhook", {
    p_provider_ref: paiement.provider_ref,
    p_payment_id: paiement.id,
    p_amount_xof: paiement.amount_xof,
    p_status: facture.status === "success" ? "SUCCESS" : "FAILED",
  });
  if (erreurRpc) throw new Error(`PAIEMENT_ACTIVATION_${erreurRpc.code ?? "ERREUR"}`);
  if (!["processed", "already_processed"].includes(String(resultat))) {
    throw new Error("PAIEMENT_ACTIVATION_IGNOREE");
  }
  return facture.status;
}

/**
 * Libère un paiement en attente que le payeur a abandonné, pour qu'il puisse
 * en démarrer un autre. Un paiement réellement réglé est activé au passage.
 */
export async function libererPaiementEnAttente(paymentId: string): Promise<StatutPaiement> {
  const statut = await reconcilierPaiementSasPay(paymentId);
  if (statut !== "pending") return statut;

  const admin = createAdminClient();
  const { data } = await admin.from("payments").select(COLONNES).eq("id", paymentId).maybeSingle();
  const paiement = data as LignePaiement | null;
  if (!paiement || paiement.status !== "pending") return (paiement?.status as StatutPaiement) ?? "failed";
  if (paiement.provider_ref && estCheckoutHeberge(paiement)) {
    await annulerSessionSasPay(paiement.provider_ref);
    // Une annulation peut croiser un paiement validé à l'instant : on relit avant de clore.
    const apres = await reconcilierPaiementSasPay(paymentId);
    if (apres !== "pending") return apres;
  } else if (paiement.provider_ref) {
    // Paiement direct déjà poussé : on ne peut pas l'annuler côté SasPay, le webhook tranchera.
    return "pending";
  }
  await admin.from("payments").update({ status: "failed" }).eq("id", paymentId).eq("status", "pending");
  return "failed";
}

/**
 * Le webhook SasPay ne transmet ni metadata ni identifiant de session :
 * on relit les checkouts récents en attente dont le montant correspond.
 */
export async function reconcilierPaiementsRecents(montant: number | null): Promise<number> {
  const fournisseur = fournisseurSasPay();
  if (!fournisseur) return 0;
  const admin = createAdminClient();
  let requete = admin
    .from("payments")
    .select("id")
    .eq("provider", fournisseur)
    .eq("status", "pending")
    .not("provider_ref", "is", null)
    .gte("created_at", new Date(Date.now() - 48 * 3600 * 1000).toISOString())
    .order("created_at", { ascending: false })
    .limit(15);
  if (montant !== null) requete = requete.eq("amount_xof", montant);
  const { data, error } = await requete;
  if (error) throw new Error("PAIEMENT_LECTURE");

  let regles = 0;
  for (const { id } of data ?? []) {
    try {
      if ((await reconcilierPaiementSasPay(id)) !== "pending") regles += 1;
    } catch (cause) {
      console.error("[saspay] Rapprochement impossible", cause instanceof Error ? cause.message : "ERREUR");
    }
  }
  return regles;
}
