import { createAdminClient } from "@/lib/supabase/admin";
import { CorpsTropVolumineux, lireCorpsLimite } from "@/lib/request-body";
import { reconcilierPaiementsRecents } from "@/lib/paiement-saspay";
import {
  confirmerPaiementSoftPaySasPay,
  lireEvenementSasPay,
  modeSasPay,
  signatureWebhookSasPayValide,
} from "@/lib/saspay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reponse(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status });
}

// SasPay checks that the configured webhook URL is reachable before saving it.
// Keep GET side-effect free; payment notifications are handled only by POST.
export async function GET() {
  return reponse(200, { ok: true, provider: "saspay" });
}

export async function POST(request: Request) {
  const mode = modeSasPay();
  if (!mode) return reponse(503, { error: "Webhook SasPay non configuré." });

  let rawBody: string;
  try {
    rawBody = await lireCorpsLimite(request, 256_000);
  } catch (error) {
    return error instanceof CorpsTropVolumineux
      ? reponse(413, { error: "Requête trop volumineuse." })
      : reponse(400, { error: "Corps de requête invalide." });
  }

  const signature = request.headers.get("X-Webhook-Signature");
  const timestamp = request.headers.get("X-Webhook-Timestamp");
  if (!signatureWebhookSasPayValide({ rawBody, signature, timestamp })) {
    return reponse(401, { error: "Signature de webhook invalide ou expirée." });
  }

  let brut: unknown;
  try {
    brut = JSON.parse(rawBody);
  } catch {
    return reponse(400, { error: "Corps JSON invalide." });
  }
  const evenement = lireEvenementSasPay(brut);
  if (!evenement) return reponse(200, { received: true, ignored: true });
  if (request.headers.get("X-Webhook-Event") !== evenement.event) {
    return reponse(400, { error: "Type d'événement incohérent." });
  }
  if (!new Set(["transaction.success", "transaction.failed", "transaction.cancelled"]).has(evenement.event)) {
    return reponse(200, { received: true, ignored: true });
  }
  try {
    const admin = createAdminClient();

    // Anciens paiements directs (SoftPay) : la transaction porte directement notre référence.
    if (evenement.paymentRef && mode === "production") {
      const { data: direct, error: erreurLecture } = await admin
        .from("payments")
        .select("id, provider_ref, amount_xof, status, payment_method")
        .eq("provider", "saspay")
        .eq("provider_ref", evenement.paymentRef)
        .like("payment_method", "saspay_softpay:%")
        .maybeSingle();
      if (erreurLecture) {
        console.error("[saspay-webhook] Lecture du paiement impossible", erreurLecture.code);
        return reponse(500, { error: "Lecture du paiement impossible." });
      }
      if (direct) {
        const facture = await confirmerPaiementSoftPaySasPay(evenement.paymentRef, direct.id, direct.amount_xof);
        if (facture.status === "pending") return reponse(200, { received: true, pending: true });
        const { data: resultat, error } = await admin.rpc("process_saspay_payment_webhook", {
          p_provider_ref: evenement.paymentRef,
          p_payment_id: direct.id,
          p_amount_xof: direct.amount_xof,
          p_status: facture.status === "success" ? "SUCCESS" : "FAILED",
        });
        if (error || !["processed", "already_processed", "ignored"].includes(String(resultat))) {
          console.error("[saspay-webhook] Traitement impossible", error?.code ?? String(resultat));
          return reponse(500, { error: "Traitement du paiement impossible." });
        }
        return reponse(200, { received: true, result: resultat });
      }
    }

    // Checkout hébergé : SasPay n'envoie ni metadata ni session. On relit les sessions
    // récentes en attente au même montant ; chaque statut est revérifié via l'API.
    const regles = await reconcilierPaiementsRecents(evenement.amount ?? null);
    return reponse(200, { received: true, reconciled: regles });
  } catch (error) {
    console.error("[saspay-webhook] Confirmation impossible", error instanceof Error ? error.message : "ERREUR");
    return reponse(502, { error: "Confirmation SasPay momentanément indisponible." });
  }
}
