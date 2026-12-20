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

// Le prestataire vérifie que l'URL répond avant de l'enregistrer.
// GET reste sans effet et ne révèle rien ; les notifications passent par POST.
export async function GET() {
  return reponse(200, { ok: true });
}

export async function HEAD() {
  return new Response(null, { status: 204 });
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: { Allow: "GET, HEAD, OPTIONS, POST" },
  });
}

export async function POST(request: Request) {
  const mode = modeSasPay();

  let rawBody: string;
  try {
    rawBody = await lireCorpsLimite(request, 256_000);
  } catch (error) {
    return error instanceof CorpsTropVolumineux
      ? reponse(413, { error: "Requête refusée." })
      : reponse(400, { error: "Requête refusée." });
  }

  // SasPay envoie un événement sans signature pour vérifier l'URL au moment
  // où le webhook est créé. Ce test est strictement sans effet métier.
  // Tous les autres événements exigent le secret HMAC ci-dessous.
  if (!mode) {
    try {
      const probe = JSON.parse(rawBody) as unknown;
      if (
        probe && typeof probe === "object" && !Array.isArray(probe) &&
        (probe as { event?: unknown }).event === "webhook.test"
      ) {
        return reponse(200, { received: true, test: true });
      }
    } catch {
      // La requête n'est pas la sonde SasPay : elle reste refusée.
    }
    return reponse(503, { error: "Service indisponible." });
  }

  const signature = request.headers.get("X-Webhook-Signature");
  const timestamp = request.headers.get("X-Webhook-Timestamp");
  if (!signatureWebhookSasPayValide({ rawBody, signature, timestamp })) {
    // Le tableau SasPay peut sonder l'URL avec webhook.test avant de révéler
    // le secret. Cette sonde est sans effet ; les événements de paiement
    // restent toujours refusés tant que la signature n'est pas valide.
    // Le secret peut déjà être configuré au moment de la sonde : on accepte
    // uniquement ce format de test, jamais un événement métier.
    try {
      const probe = JSON.parse(rawBody) as unknown;
      if (probe && typeof probe === "object" && !Array.isArray(probe)) {
        const record = probe as Record<string, unknown>;
        const event = record.event ?? record.type;
        const marqueurPaiement = [
          "amount", "payment_ref", "paymentRef", "status", "transaction", "data",
        ].some((key) => key in record);
        if (
          event === "webhook.test" || event === "test" ||
          (event === undefined && !marqueurPaiement)
        ) {
          return reponse(200, { received: true, test: true });
        }
      }
    } catch {
      // Toute autre requête reste refusée.
    }
    return reponse(401, { error: "Requête refusée." });
  }

  let brut: unknown;
  try {
    brut = JSON.parse(rawBody);
  } catch {
    return reponse(400, { error: "Requête refusée." });
  }
  const evenement = lireEvenementSasPay(brut);
  if (!evenement) return reponse(200, { received: true, ignored: true });
  if (request.headers.get("X-Webhook-Event") !== evenement.event) {
    return reponse(400, { error: "Requête refusée." });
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
        return reponse(500, { error: "Service indisponible." });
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
          return reponse(500, { error: "Service indisponible." });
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
    return reponse(502, { error: "Service indisponible." });
  }
}
