const BASE = "https://api.jeko.africa/partner_api";

export type DemandeJeko = {
  id: string;
  status: string;
  reference?: string;
  redirectUrl?: string;
  errorReason?: string | null;
};

function entetes(): Record<string, string> {
  const cle = process.env.JEKO_API_KEY;
  const idCle = process.env.JEKO_API_KEY_ID;
  if (!cle || !idCle || !process.env.JEKO_STORE_ID) throw new Error("JEKO_NON_CONFIGURE");
  return { "Content-Type": "application/json", "X-API-KEY": cle, "X-API-KEY-ID": idCle };
}

// Crée une demande de paiement avec redirection (Wave ou Orange Money)
export async function creerDemande(p: {
  montantFcfa: number;
  reference: string;
  methode: "wave" | "orange";
  urlSucces: string;
  urlEchec: string;
}): Promise<DemandeJeko> {
  const reponse = await fetch(`${BASE}/payment_requests`, {
    method: "POST",
    headers: entetes(),
    cache: "no-store",
    body: JSON.stringify({
      amountCents: p.montantFcfa * 100, // 1 FCFA = 100 « cents » chez Jèko
      currency: "XOF",
      reference: p.reference,
      storeId: process.env.JEKO_STORE_ID,
      paymentDetails: {
        type: "redirect",
        data: { paymentMethod: p.methode, successUrl: p.urlSucces, errorUrl: p.urlEchec },
      },
    }),
  });
  const texte = await reponse.text();
  if (!reponse.ok) throw new Error(`JEKO_${reponse.status} ${texte.slice(0, 160)}`);
  return JSON.parse(texte) as DemandeJeko;
}

// Relit l'état d'une demande : c'est cette lecture qui fait foi, pas l'adresse de retour
export async function lireDemande(id: string): Promise<DemandeJeko> {
  const reponse = await fetch(`${BASE}/payment_requests/${encodeURIComponent(id)}`, {
    headers: entetes(),
    cache: "no-store",
  });
  if (!reponse.ok) throw new Error(`JEKO_${reponse.status}`);
  return (await reponse.json()) as DemandeJeko;
}
