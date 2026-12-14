import { createAdminClient } from "@/lib/supabase/admin";
import { CorpsTropVolumineux, lireCorpsLimite } from "@/lib/request-body";
import {
  confirmerSessionSasPay,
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
  if (mode === "sandbox") return reponse(200, { received: true, sandbox: true });

  try {
    const admin = createAdminClient();
    let requetePaiement = admin
      .from("payments")
      .select("id, provider_ref, amount_xof, status, payment_method")
      .eq("provider", "saspay")
    if (evenement.paymentId) requetePaiement = requetePaiement.eq("id", evenement.paymentId);
    else if (evenement.sessionId) requetePaiement = requetePaiement.eq("provider_ref", evenement.sessionId);
    else if (evenement.paymentRef) requetePaiement = requetePaiement.eq("provider_ref", evenement.paymentRef);
    else return reponse(200, { received: true, ignored: true });

    const { data: paiement, error: erreurLecture } = await requetePaiement.maybeSingle();
    if (erreurLecture) {
      console.error("[saspay-webhook] Lecture du paiement impossible", erreurLecture.code);
      return reponse(500, { error: "Lecture du paiement impossible." });
    }
    if (!paiement) return reponse(200, { received: true, ignored: true });

    const softPay = typeof paiement.payment_method === "string" && paiement.payment_method.startsWith("saspay_softpay:");
    const providerRef = softPay
      ? paiement.provider_ref ?? evenement.paymentRef
      : paiement.provider_ref;
    if (!providerRef || (evenement.paymentRef && paiement.provider_ref && evenement.paymentRef !== paiement.provider_ref && softPay)) {
      return reponse(200, { received: true, ignored: true });
    }

    const facture = softPay
      ? await confirmerPaiementSoftPaySasPay(providerRef, paiement.id, paiement.amount_xof)
      : await confirmerSessionSasPay(providerRef, paiement.id);
    if (facture.paymentId !== paiement.id || facture.amount !== paiement.amount_xof || facture.currency !== "XOF") {
      return reponse(200, { received: true, ignored: true });
    }
    if (facture.status === "pending") return reponse(200, { received: true, pending: true });
    const statutEvenement = evenement.event === "transaction.success" ? "success" : "failed";
    if (facture.status !== statutEvenement) return reponse(200, { received: true, ignored: true });

    const { data: resultat, error } = await admin.rpc("process_saspay_payment_webhook", {
      p_provider_ref: facture.sessionId,
      p_payment_id: facture.paymentId,
      p_amount_xof: facture.amount,
      p_status: facture.status === "success" ? "SUCCESS" : "FAILED",
    });
    if (error) {
      console.error("[saspay-webhook] Traitement impossible", error.code);
      return reponse(500, { error: "Traitement du paiement impossible." });
    }
    if (["processed", "already_processed", "ignored"].includes(String(resultat))) {
      return reponse(200, { received: true, result: resultat });
    }
    return reponse(500, { error: "Traitement du paiement non confirmé." });
  } catch (error) {
    console.error("[saspay-webhook] Confirmation impossible", error instanceof Error ? error.message : "ERREUR");
    return reponse(502, { error: "Confirmation SasPay momentanément indisponible." });
  }
}
