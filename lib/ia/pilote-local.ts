import type { DemandeIA, Depot, Executer, Fournisseur, ResultatFournisseur } from "./types.ts";
import type { Programme } from "./perimetre.ts";
import { creerRouteur } from "./routeur.ts";
import { consigneAgent } from "./regles.ts";

export const MODELE_PILOTE = "local/qwen3-4b-maths-3e";
const ETIQUETTE_OLLAMA = "qwen3:4b-instruct-2507-q4_K_M";
const ENDPOINT = "http://127.0.0.1:11434/v1/chat/completions";

type EnvPilote = { NODE_ENV?: string; VERCEL?: string; NEXT_PUBLIC_SUPABASE_URL?: string; LEI_PILOTE_ELEVE?: string };

// Aucun serveur déployé ni projet Supabase distant, même si le drapeau est renseigné par erreur.
export function estElevePilote(env: EnvPilote, utilisateurId: string | null | undefined): boolean {
  const id = env.LEI_PILOTE_ELEVE;
  return env.NODE_ENV === "development" && !env.VERCEL &&
    ["http://127.0.0.1:54321", "http://localhost:54321"].includes(env.NEXT_PUBLIC_SUPABASE_URL ?? "") &&
    Boolean(id && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) && id === utilisateurId);
}

export function programmePilote(p: Programme | null): Programme | null {
  if (p?.niveauId !== 5 || !p.matieres.includes(1)) return null;
  return {
    ...p,
    matieres: [1],
    notions: p.notions.filter((n) => n.matiereId === 1),
    autres: [...p.autres, ...p.notions.filter((n) => n.matiereId !== 1)],
  };
}

export const echecModeleLocal = (code: string): ResultatFournisseur => ({
  ok: false, code, essayerAutre: false, facture: "non",
  cout: null, jetonsEntree: null, jetonsSortie: null, generationId: null,
});

const entier = (v: unknown): number | null =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null;

export function creerFournisseurPilote(appel: typeof fetch = fetch): Fournisseur {
  return async ({ modele, messages, maxSortie, temperature }) => {
    if (modele.id !== MODELE_PILOTE || modele.input_usd_per_m !== 0 || modele.output_usd_per_m !== 0)
      return echecModeleLocal("modele_interdit");
    try {
      const r = await appel(ENDPOINT, {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(55_000),
        body: JSON.stringify({
          model: ETIQUETTE_OLLAMA, messages, max_tokens: maxSortie,
          temperature: temperature ?? 0.2, stream: false,
        }),
      });
      if (!r.ok) return echecModeleLocal("modele_local_indisponible");
      const data = await r.json();
      const choix = data?.choices?.[0];
      const texte = typeof choix?.message?.content === "string" ? choix.message.content.trim() : "";
      const entree = entier(data?.usage?.prompt_tokens);
      const sortie = entier(data?.usage?.completion_tokens);
      if (!texte || choix.finish_reason !== "stop" || entree === null || sortie === null || sortie > maxSortie)
        return echecModeleLocal("modele_local_invalide");
      return {
        ok: true, texte, tronque: false,
        // Écriture d’une mesure réelle à coût nul, avec le mécanisme de portefeuille existant.
        facture: "oui", cout: 0, jetonsEntree: entree, jetonsSortie: sortie, generationId: null,
      };
    } catch {
      return echecModeleLocal("modele_local_indisponible");
    }
  };
}

export function creerExecuteurPilote({
  env, depot, accordRequis, appel,
}: {
  env: EnvPilote;
  depot: Depot;
  accordRequis: () => Promise<boolean>;
  appel?: typeof fetch;
}): Executer {
  const executer = creerRouteur({
    depot: {
      ...depot,
      async agent(id, utilisateurId) {
        const agent = await depot.agent(id, utilisateurId);
        // Le modèle est inscrit comme principal via les réglages de la base de test.
        if (!agent?.for_students || agent.primary_model !== MODELE_PILOTE) return null;
        return { ...agent, fallback_model: null };
      },
    },
    fournisseur: creerFournisseurPilote(appel),
    consigne: (agent, perimetre, cadre) => [
      "Pilote de maths de 3e : donne le résultat dès la première phrase. Puis justifie en quatre phrases et 90 mots maximum. Pas de titre, d’emoji, de reformulation de l’énoncé ni d’exemple supplémentaire.",
      consigneAgent(agent, perimetre, cadre),
    ].join("\n"),
  });

  return async (d: DemandeIA) => {
    if (!estElevePilote(env, d.utilisateurId) || d.agentId !== "athena" ||
        (!d.controle && d.perimetre?.notion.matiereId !== 1) || !(await accordRequis()))
      return { ok: false, code: "pilote_indisponible" };
    return executer({ ...d, maxSortie: Math.min(d.maxSortie ?? 280, 280) });
  };
}
