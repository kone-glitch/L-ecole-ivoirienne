const BASE = "https://api.jeko.africa/partner_api";
const METHODES = ["wave", "orange", "mtn", "moov", "djamo"] as const;

export type MethodeJeko = (typeof METHODES)[number];

export type DemandeJeko = {
  id: string;
  storeId?: string;
  reference?: string;
  type?: string;
  paymentMethod?: string;
  status: string;
  redirectUrl?: string;
  errorReason?: string | null;
  retryAfterSeconds?: number;
};

function storeId(): string {
  const id = process.env.JEKO_STORE_ID?.trim();
  if (!id) throw new Error("JEKO_NON_CONFIGURE");
  return id;
}

function entetes(): Record<string, string> {
  const cle = process.env.JEKO_API_KEY;
  const idCle = process.env.JEKO_API_KEY_ID;
  if (!cle || !idCle) throw new Error("JEKO_NON_CONFIGURE");
  return { "Content-Type": "application/json", "X-API-KEY": cle, "X-API-KEY-ID": idCle };
}

function estObjet(valeur: unknown): valeur is Record<string, unknown> {
  return typeof valeur === "object" && valeur !== null && !Array.isArray(valeur);
}

async function jsonJeko(reponse: Response): Promise<Record<string, unknown>> {
  const texte = await reponse.text();
  let contenu: unknown;
  try {
    contenu = JSON.parse(texte);
  } catch {
    contenu = null;
  }

  if (!reponse.ok) {
    if (estObjet(contenu) && contenu.id === "business_not_enabled_for_api_access") {
      throw new Error("JEKO_API_ACCESS_DISABLED");
    }
    if (
      estObjet(contenu) &&
      (contenu.id === "partner_api_disabled" ||
        (typeof contenu.message === "string" &&
          contenu.message.toLowerCase().includes("partner api is disabled")))
    ) {
      throw new Error("JEKO_PARTNER_API_DISABLED");
    }
    const id = estObjet(contenu) && typeof contenu.id === "string"
      ? contenu.id.replace(/[^A-Za-z0-9_]/g, "").slice(0, 60)
      : "";
    throw new Error(`JEKO_HTTP_${reponse.status}${id ? `_${id}` : ""}`);
  }
  if (!estObjet(contenu)) throw new Error("JEKO_REPONSE_INVALIDE");
  return contenu;
}

async function appelerJeko(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(15000) });
  } catch {
    throw new Error("JEKO_RESEAU");
  }
}

function urlDeRetour(url: string): string {
  let resultat: URL;
  try {
    resultat = new URL(url);
  } catch {
    throw new Error("SITE_URL_NON_CONFIGURE");
  }
  const local = resultat.hostname === "localhost" || resultat.hostname === "127.0.0.1";
  if (
    (resultat.protocol !== "https:" && !(local && resultat.protocol === "http:")) ||
    resultat.username || resultat.password
  ) {
    throw new Error("SITE_URL_NON_CONFIGURE");
  }
  return resultat.origin;
}

// Crée une demande Jèko Checkout. Les montants XOF sont envoyés en centimes,
// comme l'exige le champ amountCents de l'API Jèko.
export async function creerDemande(p: {
  montantFcfa: number;
  reference: string;
  methode: MethodeJeko;
  urlSucces: string;
  urlEchec: string;
}): Promise<DemandeJeko> {
  if (
    !Number.isSafeInteger(p.montantFcfa) ||
    p.montantFcfa <= 0 ||
    p.montantFcfa > Math.floor(Number.MAX_SAFE_INTEGER / 100) ||
    !p.reference || p.reference.length < 5 || p.reference.length > 100 ||
    !METHODES.includes(p.methode)
  ) {
    throw new Error("JEKO_PARAMETRES_INVALIDES");
  }
  const origine = urlDeRetour(p.urlSucces);
  if (urlDeRetour(p.urlEchec) !== origine) throw new Error("SITE_URL_NON_CONFIGURE");

  const idMagasin = storeId();
  const reponse = await appelerJeko(`${BASE}/payment_requests`, {
    method: "POST",
    headers: entetes(),
    body: JSON.stringify({
      amountCents: p.montantFcfa * 100,
      currency: "XOF",
      reference: p.reference,
      storeId: idMagasin,
      paymentDetails: {
        type: "redirect",
        data: { paymentMethod: p.methode, successUrl: p.urlSucces, errorUrl: p.urlEchec },
      },
    }),
  });
  const contenu = await jsonJeko(reponse);
  const demande = contenu as unknown as DemandeJeko;

  if (
    typeof demande.id !== "string" ||
    demande.storeId !== idMagasin ||
    demande.reference !== p.reference ||
    demande.type !== "redirect" ||
    demande.paymentMethod !== p.methode ||
    demande.status !== "pending" ||
    typeof demande.redirectUrl !== "string"
  ) {
    throw new Error("JEKO_REPONSE_INVALIDE");
  }

  let urlPaiement: URL;
  try {
    urlPaiement = new URL(demande.redirectUrl);
  } catch {
    throw new Error("JEKO_URL_INVALIDE");
  }
  if (urlPaiement.protocol !== "https:" || urlPaiement.hostname !== "pay.jeko.africa") {
    throw new Error("JEKO_URL_INVALIDE");
  }

  return demande;
}

// L'API peut fournir Retry-After pour éviter des interrogations trop fréquentes.
export async function lireDemande(id: string): Promise<DemandeJeko> {
  if (!id || id.length > 100) throw new Error("JEKO_ID_INVALIDE");
  const reponse = await appelerJeko(`${BASE}/payment_requests/${encodeURIComponent(id)}`, {
    headers: entetes(),
  });
  const contenu = await jsonJeko(reponse);
  if (typeof contenu.id !== "string" || contenu.id !== id || typeof contenu.status !== "string") {
    throw new Error("JEKO_REPONSE_INVALIDE");
  }

  const demande = contenu as unknown as DemandeJeko;
  const attente = Number(reponse.headers.get("Retry-After"));
  if (Number.isFinite(attente) && attente > 0) {
    demande.retryAfterSeconds = Math.min(Math.max(Math.ceil(attente), 5), 300);
  }
  return demande;
}

export type LienPaiementJeko = {
  id: string;
  storeId: string;
  title: string;
  amount: { amount: number; currency: string };
  allowMultiplePayments: boolean;
  canReceivePayments: boolean;
  link: string;
};

// Les liens Jèko ouvrent leur checkout hébergé, qui laisse le payeur choisir
// un moyen disponible pour le magasin, notamment une carte bancaire.
export async function creerLienPaiement(p: {
  montantFcfa: number;
  titre: string;
}): Promise<LienPaiementJeko> {
  if (
    !Number.isSafeInteger(p.montantFcfa) ||
    p.montantFcfa < 100 ||
    p.montantFcfa > Math.floor(Number.MAX_SAFE_INTEGER / 100) ||
    p.titre.trim().length < 10 ||
    p.titre.length > 255
  ) {
    throw new Error("JEKO_PARAMETRES_INVALIDES");
  }

  const idMagasin = storeId();
  const reponse = await appelerJeko(`${BASE}/payment_links`, {
    method: "POST",
    headers: entetes(),
    body: JSON.stringify({
      storeId: idMagasin,
      title: p.titre.trim(),
      amountCents: p.montantFcfa * 100,
      currency: "XOF",
      allowMultiplePayments: false,
    }),
  });
  const contenu = await jsonJeko(reponse);
  const lien = contenu as unknown as LienPaiementJeko;

  if (
    typeof lien.id !== "string" ||
    lien.storeId !== idMagasin ||
    lien.amount?.amount !== p.montantFcfa * 100 ||
    lien.amount.currency !== "XOF" ||
    lien.allowMultiplePayments !== false ||
    lien.canReceivePayments !== true ||
    typeof lien.link !== "string"
  ) {
    throw new Error("JEKO_REPONSE_INVALIDE");
  }

  let urlPaiement: URL;
  try {
    urlPaiement = new URL(lien.link);
  } catch {
    throw new Error("JEKO_URL_INVALIDE");
  }
  if (urlPaiement.protocol !== "https:" || urlPaiement.hostname !== "pay.jeko.africa") {
    throw new Error("JEKO_URL_INVALIDE");
  }

  return lien;
}
