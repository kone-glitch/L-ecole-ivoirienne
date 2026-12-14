import { createHmac, timingSafeEqual } from "node:crypto";

export type ModeSasPay = "sandbox" | "production";
type Objet = Record<string, unknown>;

type Configuration = {
  mode: ModeSasPay;
  apiKey: string;
  webhookSecret: string;
  base: string;
};

export type PaiementSasPay = {
  sessionId: string;
  paymentId: string;
  amount: number;
  currency: "XOF";
  status: "pending" | "success" | "failed";
};

export type MoyenPaiementSasPay = {
  code: string;
  nom: string;
  otpRequired: boolean;
  otpInstructions: string;
};

function estObjet(value: unknown): value is Objet {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function configuration(): Configuration {
  const mode = process.env.SASPAY_MODE?.trim();
  const apiKey = process.env.SASPAY_API_KEY?.trim();
  const webhookSecret = process.env.SASPAY_WEBHOOK_SECRET?.trim();
  if ((mode !== "sandbox" && mode !== "production") || !apiKey || !webhookSecret) {
    throw new Error("SASPAY_NON_CONFIGURE");
  }
  // L'environnement est déterminé par l'hôte, pas seulement par le préfixe de clé.
  if ((mode === "sandbox" && !apiKey.startsWith("sk_test_")) || (mode === "production" && !apiKey.startsWith("sk_live_"))) {
    throw new Error("SASPAY_CLE_MODE_INVALIDE");
  }
  return {
    mode,
    apiKey,
    webhookSecret,
    base: mode === "sandbox" ? "https://sandbox-api.saspay.me" : "https://api.saspay.me",
  };
}

export function modeSasPay(): ModeSasPay | null {
  const mode = process.env.SASPAY_MODE?.trim();
  return mode === "sandbox" || mode === "production" ? mode : null;
}

/** Noms des réglages à corriger, sans jamais exposer leur contenu. */
export function variablesSasPayManquantes(): string[] {
  const mode = process.env.SASPAY_MODE?.trim();
  const apiKey = process.env.SASPAY_API_KEY?.trim();
  const webhookSecret = process.env.SASPAY_WEBHOOK_SECRET?.trim();
  const rawSite = process.env.SITE_URL?.trim();
  const manquantes: string[] = [];

  if (mode !== "sandbox" && mode !== "production") manquantes.push("SASPAY_MODE");
  if (!apiKey) manquantes.push("SASPAY_API_KEY");
  else if (
    (mode === "sandbox" && !apiKey.startsWith("sk_test_")) ||
    (mode === "production" && !apiKey.startsWith("sk_live_"))
  ) {
    manquantes.push("SASPAY_API_KEY (préfixe incompatible avec SASPAY_MODE)");
  }
  if (!webhookSecret) manquantes.push("SASPAY_WEBHOOK_SECRET");

  let siteValide = false;
  try {
    const site = new URL(rawSite ?? "");
    const local = site.hostname === "localhost" || site.hostname === "127.0.0.1";
    siteValide =
      (site.protocol === "https:" || (local && site.protocol === "http:")) &&
      !site.username &&
      !site.password;
  } catch {
    // L'adresse absente ou mal formée est signalée sans révéler sa valeur.
  }
  if (!siteValide) manquantes.push("SITE_URL (URL HTTPS publique)");

  return manquantes;
}

export function saspayEstConfigure(): boolean {
  return variablesSasPayManquantes().length === 0;
}

function origineSite(): string {
  const rawSite = process.env.SITE_URL?.trim();
  if (!rawSite) throw new Error("SITE_URL_NON_CONFIGURE");
  let site: URL;
  try {
    site = new URL(rawSite);
  } catch {
    throw new Error("SITE_URL_NON_CONFIGURE");
  }
  const local = site.hostname === "localhost" || site.hostname === "127.0.0.1";
  if ((site.protocol !== "https:" && !(local && site.protocol === "http:")) || site.username || site.password) {
    throw new Error("SITE_URL_NON_CONFIGURE");
  }
  return site.origin;
}

async function requete(url: string, init: RequestInit): Promise<Objet> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(15000) });
  } catch {
    throw new Error("SASPAY_RESEAU");
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("SASPAY_REPONSE_INVALIDE");
  }
  if (!response.ok) throw new Error(`SASPAY_HTTP_${response.status}`);
  if (!estObjet(body)) throw new Error("SASPAY_REPONSE_INVALIDE");
  return estObjet(body.data) ? body.data : body;
}

function headers(config: Configuration): HeadersInit {
  return { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" };
}

/** Lit les réseaux PAYIN réellement disponibles pour ce compte, côté serveur uniquement. */
export async function lireMoyensPaiementSasPay(pays = "CI"): Promise<MoyenPaiementSasPay[]> {
  const config = configuration();
  let response: Response;
  try {
    response = await fetch(`${config.base}/api/v1/pricing/my-rates/`, {
      method: "GET",
      headers: { Authorization: `Bearer ${config.apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(7000),
    });
  } catch {
    throw new Error("SASPAY_RESEAU");
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("SASPAY_REPONSE_INVALIDE");
  }
  if (!response.ok) throw new Error(`SASPAY_HTTP_${response.status}`);

  const lignes = Array.isArray(body)
    ? body
    : estObjet(body) && Array.isArray(body.data)
      ? body.data
      : null;
  if (!lignes) throw new Error("SASPAY_REPONSE_INVALIDE");

  const uniques = new Map<string, MoyenPaiementSasPay>();
  for (const ligne of lignes) {
    if (!estObjet(ligne) || ligne.country_code !== pays.toUpperCase()) continue;
    if (!estObjet(ligne.payin) || ligne.payin.available !== true) continue;
    if (typeof ligne.network_code !== "string" || typeof ligne.network_name !== "string") continue;

    const code = ligne.network_code.trim().slice(0, 80);
    const nom = ligne.network_name.trim().slice(0, 60);
    if (!/^[a-z0-9_-]+$/i.test(code) || !nom) continue;
    uniques.set(code, {
      code,
      nom,
      otpRequired: ligne.payin.otp_required === true,
      otpInstructions: typeof ligne.payin.otp_instructions === "string"
        ? ligne.payin.otp_instructions.trim().slice(0, 240)
        : "",
    });
  }

  return [...uniques.values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

function uuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function montantXof(value: unknown): number {
  if (typeof value !== "string" && typeof value !== "number") return NaN;
  const texte = String(value);
  if (!/^\d+(?:\.\d{1,2})?$/.test(texte)) return NaN;
  const nombre = Number(texte);
  return Number.isSafeInteger(nombre) ? nombre : NaN;
}

function montantDecimalPositif(value: unknown): number {
  if (typeof value !== "string" && typeof value !== "number") return NaN;
  const texte = String(value);
  if (!/^\d+(?:\.\d{1,2})?$/.test(texte)) return NaN;
  const nombre = Number(texte);
  return Number.isFinite(nombre) && nombre > 0 ? nombre : NaN;
}

function metadataCorrespond(session: Objet, paymentIdAttendu: string): boolean {
  const metadata = estObjet(session.metadata) ? session.metadata : null;
  const paymentId = metadata?.payment_id;
  // L'identifiant de session conservé en base lie déjà cette session à ce paiement.
  // Si SasPay renvoie les métadonnées, on rejette tout identifiant contradictoire.
  return paymentId === undefined || paymentId === null || paymentId === "" || paymentId === paymentIdAttendu;
}

function urlCheckout(value: unknown, mode: ModeSasPay): string {
  if (typeof value !== "string") throw new Error("SASPAY_URL_MANQUANTE");
  let checkout: URL;
  try {
    checkout = new URL(value);
  } catch {
    throw new Error("SASPAY_URL_INVALIDE");
  }
  // SasPay documents pay.saspay.me for hosted sessions; softpay can return
  // provider-owned paths other than /checkout, so validate the origin instead.
  const domainesAutorises = mode === "sandbox"
    ? new Set(["pay.saspay.me", "sandbox-checkout.saspay.me"])
    : new Set(["pay.saspay.me"]);
  if (
    checkout.protocol !== "https:" ||
    !domainesAutorises.has(checkout.hostname) ||
    checkout.username ||
    checkout.password ||
    checkout.port
  ) {
    throw new Error("SASPAY_URL_INVALIDE");
  }
  return checkout.toString();
}

export async function lireUrlCheckoutSasPay(sessionId: string, paymentIdAttendu: string): Promise<string> {
  if (!uuid(sessionId) || !uuid(paymentIdAttendu)) throw new Error("SASPAY_REFERENCE_INVALIDE");
  const config = configuration();
  const session = await requete(`${config.base}/api/v1/checkout-sessions/${encodeURIComponent(sessionId)}/`, {
    method: "GET",
    headers: headers(config),
  });
  if (session.id !== sessionId || !metadataCorrespond(session, paymentIdAttendu)) {
    throw new Error("SASPAY_SESSION_INVALIDE");
  }
  return urlCheckout(session.checkout_url, config.mode);
}

export async function creerSessionSasPay(p: {
  paymentId: string;
  amount: number;
  customerName: string;
  customerEmail: string;
}): Promise<{ sessionId: string; checkoutUrl: string }> {
  if (!uuid(p.paymentId) || !Number.isSafeInteger(p.amount) || p.amount < 200 || p.amount > 1_000_000) {
    throw new Error("SASPAY_PARAMETRES_INVALIDES");
  }
  if (!p.customerName.trim() || !p.customerEmail.trim()) throw new Error("SASPAY_CLIENT_INVALIDE");

  const config = configuration();
  const site = origineSite();
  const retour = new URL(`/paiement/retour?p=${encodeURIComponent(p.paymentId)}`, site).toString();
  const session = await requete(`${config.base}/api/v1/checkout-sessions/`, {
    method: "POST",
    headers: headers(config),
    body: JSON.stringify({
      amount: p.amount.toFixed(2),
      currency: "XOF",
      country: "CI",
      description: "Abonnement L’École Ivoirienne",
      customer_email: p.customerEmail.trim().slice(0, 254),
      customer_name: p.customerName.trim().slice(0, 120),
      return_url: retour,
      metadata: { payment_id: p.paymentId },
    }),
  });
  if (!uuid(session.id)) throw new Error("SASPAY_SESSION_INVALIDE");
  return { sessionId: session.id, checkoutUrl: urlCheckout(session.checkout_url, config.mode) };
}

/** Crée une initiation SoftPay avec un réseau choisi et un montant venant du serveur. */
export async function creerPaiementSoftPaySasPay(p: {
  paymentId: string;
  amount: number;
  network: string;
  customer: { email: string; firstName: string; lastName: string; phone: string };
  otp?: string;
}): Promise<{ paymentRef: string; checkoutUrl: string | null }> {
  if (!uuid(p.paymentId) || !Number.isSafeInteger(p.amount) || p.amount < 200 || p.amount > 1_000_000) {
    throw new Error("SASPAY_PARAMETRES_INVALIDES");
  }
  if (!/^[a-z0-9_-]{1,80}$/i.test(p.network)) throw new Error("SASPAY_RESEAU_INVALIDE");
  if (!p.customer.email.trim() || !p.customer.firstName.trim() || !p.customer.lastName.trim() || !/^\+225\d{10}$/.test(p.customer.phone)) {
    throw new Error("SASPAY_CLIENT_INVALIDE");
  }
  if (p.otp && !/^\d{4,8}$/.test(p.otp)) throw new Error("SASPAY_OTP_INVALIDE");

  const config = configuration();
  const site = origineSite();
  const retour = new URL(`/paiement/retour?p=${encodeURIComponent(p.paymentId)}`, site).toString();
  const body = {
    amount: p.amount.toFixed(2),
    currency: "XOF",
    country: "CI",
    network: p.network,
    customer: {
      email: p.customer.email.trim().slice(0, 254),
      first_name: p.customer.firstName.trim().slice(0, 80),
      last_name: p.customer.lastName.trim().slice(0, 80),
      phone: p.customer.phone,
    },
    return_url: retour,
    metadata: { payment_id: p.paymentId },
    ...(p.otp ? { otp: p.otp } : {}),
  };
  const payment = await requete(`${config.base}/api/v1/payments/softpay/`, {
    method: "POST",
    headers: { ...headers(config), "Idempotency-Key": p.paymentId },
    body: JSON.stringify(body),
  });
  if (!uuid(payment.id)) throw new Error("SASPAY_PAIEMENT_INVALIDE");
  const checkoutUrl = typeof payment.checkout_url === "string" && payment.checkout_url.trim()
    ? urlCheckout(payment.checkout_url, config.mode)
    : null;
  return { paymentRef: payment.id, checkoutUrl };
}

/** Vérifie un paiement SoftPay auprès de l'API avant que le webhook signé le traite. */
export async function confirmerPaiementSoftPaySasPay(
  paymentRef: string,
  paymentIdAttendu: string,
  montantAttendu: number,
): Promise<PaiementSasPay> {
  if (!uuid(paymentRef) || !uuid(paymentIdAttendu) || !Number.isSafeInteger(montantAttendu) || montantAttendu <= 0) {
    throw new Error("SASPAY_REFERENCE_INVALIDE");
  }
  const config = configuration();
  const transaction = await requete(
    `${config.base}/api/v1/payments/${encodeURIComponent(paymentRef)}/verify/`,
    { method: "GET", headers: headers(config) },
  );
  const amount = montantXof(transaction.requested_amount);
  const metadata = estObjet(transaction.metadata) ? transaction.metadata : null;
  if (
    transaction.id !== paymentRef ||
    transaction.currency !== "XOF" ||
    amount !== montantAttendu ||
    (metadata?.payment_id !== undefined && metadata.payment_id !== paymentIdAttendu) ||
    String(transaction.transaction_type).toUpperCase() !== "PAIEMENT" ||
    String(transaction.flow_direction).toUpperCase() !== "INBOUND"
  ) {
    throw new Error("SASPAY_TRANSACTION_INVALIDE");
  }
  const status = String(transaction.status).toUpperCase();
  const mapped = status === "SUCCESS" ? "success" : ["FAILED", "CANCELLED"].includes(status) ? "failed" : "pending";
  return { sessionId: paymentRef, paymentId: paymentIdAttendu, amount, currency: "XOF", status: mapped };
}

export async function confirmerSessionSasPay(sessionId: string, paymentIdAttendu: string): Promise<PaiementSasPay> {
  if (!uuid(sessionId) || !uuid(paymentIdAttendu)) throw new Error("SASPAY_REFERENCE_INVALIDE");
  const config = configuration();

  const [session, statut] = await Promise.all([
    requete(`${config.base}/api/v1/checkout-sessions/${encodeURIComponent(sessionId)}/`, {
      method: "GET",
      headers: headers(config),
    }),
    requete(`${config.base}/api/v1/checkout-sessions/${encodeURIComponent(sessionId)}/status/`, {
      method: "GET",
      headers: headers(config),
    }),
  ]);

  const amount = montantXof(session.amount);
  if (
    session.id !== sessionId || !metadataCorrespond(session, paymentIdAttendu) ||
    amount <= 0 || session.currency !== "XOF"
  ) {
    throw new Error("SASPAY_SESSION_INVALIDE");
  }

  const statusSession = typeof statut.status === "string" ? statut.status.toUpperCase() : "";
  const statusTransaction = typeof statut.transaction_status === "string" ? statut.transaction_status.toUpperCase() : "";
  if (statusSession === "CANCELLED" || statusSession === "EXPIRED" || statusTransaction === "FAILED" || statusTransaction === "CANCELLED") {
    return { sessionId, paymentId: paymentIdAttendu, amount, currency: "XOF", status: "failed" };
  }
  if (statusSession !== "PAID" || statusTransaction !== "SUCCESS") {
    return { sessionId, paymentId: paymentIdAttendu, amount, currency: "XOF", status: "pending" };
  }

  if (!uuid(statut.transaction_id)) throw new Error("SASPAY_TRANSACTION_INVALIDE");
  const transaction = await requete(
    `${config.base}/api/v1/payments/${encodeURIComponent(statut.transaction_id)}/verify/`,
    { method: "GET", headers: headers(config) },
  );
  const montantTransactionValide = transaction.currency === "XOF"
    ? montantXof(transaction.requested_amount) === amount
    // SasPay converts card sessions to USD; the checkout session remains the XOF source amount.
    : transaction.currency === "USD" && Number.isFinite(montantDecimalPositif(transaction.requested_amount));
  if (
    transaction.id !== statut.transaction_id ||
    typeof statut.transaction_reference !== "string" || transaction.reference !== statut.transaction_reference ||
    String(transaction.status).toUpperCase() !== "SUCCESS" ||
    String(transaction.transaction_type).toUpperCase() !== "PAIEMENT" ||
    String(transaction.flow_direction).toUpperCase() !== "INBOUND" ||
    !montantTransactionValide
  ) {
    if (["FAILED", "CANCELLED"].includes(String(transaction.status).toUpperCase())) {
      return { sessionId, paymentId: paymentIdAttendu, amount, currency: "XOF", status: "failed" };
    }
    throw new Error("SASPAY_TRANSACTION_INVALIDE");
  }
  return { sessionId, paymentId: paymentIdAttendu, amount, currency: "XOF", status: "success" };
}

export function signatureWebhookSasPayValide(input: {
  rawBody: string;
  signature: string | null;
  timestamp: string | null;
  nowSeconds?: number;
}): boolean {
  try {
    const config = configuration();
    if (!input.signature || !/^[a-f0-9]{64}$/.test(input.signature) || !input.timestamp || !/^\d{10}$/.test(input.timestamp)) return false;
    const timestamp = Number(input.timestamp);
    const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (Math.abs(now - timestamp) > 300) return false;
    const expected = createHmac("sha256", config.webhookSecret)
      .update(`${input.timestamp}.${input.rawBody}`, "utf8")
      .digest("hex");
    return timingSafeEqual(Buffer.from(input.signature, "ascii"), Buffer.from(expected, "ascii"));
  } catch {
    return false;
  }
}

export function lireEvenementSasPay(value: unknown): { event: string; paymentId?: string; sessionId?: string; paymentRef?: string } | null {
  if (!estObjet(value) || !estObjet(value.data)) return null;
  const event = typeof value.event === "string" ? value.event : "";
  const metadata = estObjet(value.data.metadata) ? value.data.metadata : null;
  const paymentId = metadata?.payment_id;
  const sessionValue = value.data.checkout_session_id ?? value.data.session_id ?? value.data.checkout_session;
  const sessionId = typeof sessionValue === "string"
    ? sessionValue
    : estObjet(sessionValue) ? sessionValue.id : undefined;
  const paymentRef = uuid(value.data.id) ? value.data.id : undefined;
  return {
    event,
    ...(uuid(paymentId) ? { paymentId } : {}),
    ...(uuid(sessionId) ? { sessionId } : {}),
    ...(paymentRef ? { paymentRef } : {}),
  };
}
