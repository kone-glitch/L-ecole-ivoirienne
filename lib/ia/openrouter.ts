import type { Fournisseur, ResultatFournisseur } from "./types";

const BASE = "https://openrouter.ai/api/v1";
const DELAI_MS = 45_000;

const entier = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);
const montant = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

const RIEN = { cout: null, jetonsEntree: null, jetonsSortie: null, generationId: null };

export function creerOpenRouter(cle: string | undefined, appel: typeof fetch = fetch): Fournisseur {
  return async ({ modele, messages, maxSortie, temperature }): Promise<ResultatFournisseur> => {
    if (!cle) return { ...RIEN, ok: false, facture: "non", code: "cle_absente", essayerAutre: false };

    let reponse: Response;
    let corps: any;
    try {
      reponse = await appel(`${BASE}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${cle}` },
        signal: AbortSignal.timeout(DELAI_MS),
        body: JSON.stringify({
          model: modele.id,
          messages,
          max_tokens: maxSortie,
          // Les modèles Claude refusent une température différente de leur réglage d'origine.
          ...(modele.id.startsWith("anthropic/") ? {} : { temperature: temperature ?? 0.4 }),
          ...(modele.reasoning ? { reasoning: { enabled: false } } : {}),
          provider: {
            // Ni conservation ni réutilisation des messages des élèves.
            data_collection: "deny",
            zdr: true,
            // Jamais plus cher que le prix ayant servi à réserver le budget.
            max_price: { prompt: modele.input_usd_per_m, completion: modele.output_usd_per_m },
          },
        }),
      });
      corps = await reponse.json().catch(() => null);
    } catch {
      // Délai dépassé ou coupure : la requête a pu être traitée et facturée.
      return { ...RIEN, ok: false, facture: "inconnu", code: "reseau", essayerAutre: false };
    }

    const infos = {
      cout: montant(corps?.usage?.cost),
      jetonsEntree: entier(corps?.usage?.prompt_tokens),
      jetonsSortie: entier(corps?.usage?.completion_tokens),
      generationId: typeof corps?.id === "string" ? corps.id : null,
    };
    const facture = infos.cout === null ? ("inconnu" as const) : ("oui" as const);

    if (!reponse.ok) {
      // Refusée avant génération pour ces statuts ; incertain pour les autres.
      const nonFacturee = [400, 401, 402, 403, 404, 429, 503].includes(reponse.status);
      return {
        ...infos,
        ok: false,
        facture: nonFacturee ? "non" : facture,
        code: `http_${reponse.status}`,
        essayerAutre: [404, 429, 500, 502, 503].includes(reponse.status),
      };
    }

    // Une erreur peut arriver dans une réponse 200.
    const choix = corps?.choices?.[0];
    if (!corps || corps.error || choix?.error || choix?.finish_reason === "error")
      return { ...infos, ok: false, facture, code: "generation", essayerAutre: true };

    // Contenu refusé par le modèle : rien n'est montré, même si un début de texte est arrivé.
    if (choix?.finish_reason === "content_filter")
      return { ...infos, ok: false, facture, code: "refus_contenu", essayerAutre: false };

    const texte = typeof choix?.message?.content === "string" ? choix.message.content.trim() : "";
    if (!texte) return { ...infos, ok: false, facture, code: "reponse_vide", essayerAutre: false };
    return { ...infos, ok: true, facture, texte, tronque: choix.finish_reason === "length" };
  };
}

// Lecture gratuite des limites de la clé. La clé elle-même n'est jamais renvoyée.
export async function etatCle(cle: string | undefined) {
  if (!cle) return { etat: "absente" as const };
  try {
    const reponse = await fetch(`${BASE}/key`, {
      headers: { Authorization: `Bearer ${cle}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!reponse.ok) return { etat: "erreur" as const };
    const { data } = await reponse.json();
    return { etat: "ok" as const, limite: montant(data?.limit), reste: montant(data?.limit_remaining) };
  } catch {
    return { etat: "erreur" as const };
  }
}
