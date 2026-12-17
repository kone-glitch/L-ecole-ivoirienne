import { createHmac, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { CorpsTropVolumineux, lireCorpsLimite } from "@/lib/request-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type TransactionWebhook = {
  amount?: { amount?: number; currency?: string };
  paymentMethod?: string;
  status?: string;
  storeId?: string;
  transactionType?: string;
  transactionDetails?: { id?: string; reference?: string; paymentLinkId?: string };
};

function reponse(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status });
}

function signatureValide(corps: string, recue: string | null, secret: string) {
  if (!recue || !/^[a-f0-9]{64}$/i.test(recue)) return false;
  const attendue = createHmac("sha256", secret).update(corps, "utf8").digest("hex");
  return timingSafeEqual(
    Buffer.from(recue.toLowerCase(), "ascii"),
    Buffer.from(attendue, "ascii"),
  );
}

function estObjet(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function estUuid(value: string | undefined): value is string {
  return Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value));
}

export async function POST(request: Request) {
  const secret = process.env.JEKO_WEBHOOK_SECRET;
  const idMagasin = process.env.JEKO_STORE_ID?.trim();
  if (!secret || !idMagasin) return reponse(503, { error: "Service indisponible." });

  let corps: string;
  try {
    corps = await lireCorpsLimite(request, 256_000);
  } catch (error) {
    if (error instanceof CorpsTropVolumineux) {
      return reponse(413, { error: "Requête refusée." });
    }
    return reponse(400, { error: "Requête refusée." });
  }
  if (!signatureValide(corps, request.headers.get("Jeko-Signature"), secret)) {
    return reponse(401, { error: "Requête refusée." });
  }

  const evenement = request.headers.get("Jeko-Event");
  if (!evenement) return reponse(400, { error: "Requête refusée." });
  if (evenement !== "TRANSACTION_COMPLETED") return reponse(200, { received: true, ignored: true });

  let brut: unknown;
  try {
    brut = JSON.parse(corps);
  } catch {
    return reponse(400, { error: "Requête refusée." });
  }
  if (!estObjet(brut)) return reponse(400, { error: "Requête refusée." });

  const transaction = brut as TransactionWebhook;
  const details = transaction.transactionDetails;
  const montant = transaction.amount?.amount;
  const reference = estUuid(details?.reference) ? details.reference : null;
  if (transaction.storeId !== idMagasin) return reponse(200, { received: true, ignored: true });
  if (transaction.transactionType !== "payment" || transaction.status !== "success") {
    return reponse(200, { received: true, ignored: true });
  }
  if (typeof montant !== "number" || !Number.isSafeInteger(montant) || montant <= 0 ||
      transaction.amount?.currency !== "XOF") {
    return reponse(200, { received: true, ignored: true });
  }
  const identifiant = details?.paymentLinkId
    ? (typeof details.paymentLinkId === "string" ? "lien:" + details.paymentLinkId : "")
    : (typeof details?.id === "string" ? details.id : "");
  // Une référence interne seule ne prouve pas le rattachement au paiement Jeko.
  if (!identifiant || identifiant.length > 120 || identifiant.trim() !== identifiant) {
    return reponse(200, { received: true, ignored: true });
  }

  try {
    const admin = createAdminClient();
    const { data: resultat, error } = await admin.rpc("process_jeko_payment_webhook", {
      p_request_id: identifiant,
      p_reference: reference,
      p_amount_cents: montant,
      p_currency: transaction.amount?.currency ?? null,
      p_method: transaction.paymentMethod ?? null,
      p_store_id: transaction.storeId ?? null,
    });
    if (error) {
      console.error("[jeko-webhook] Traitement impossible", error.code);
      return reponse(500, { error: "Service indisponible." });
    }
    if (resultat === "retry") return reponse(503, { error: "Confirmation en cours. Réessaie plus tard." });
    if (resultat === "processed" || resultat === "already_processed" || resultat === "ignored") {
      return reponse(200, { received: true, result: resultat });
    }
    return reponse(500, { error: "Service indisponible." });
  } catch (error) {
    console.error("[jeko-webhook] Erreur serveur", error instanceof Error ? error.message : "ERREUR");
    return reponse(500, { error: "Service indisponible." });
  }
}
