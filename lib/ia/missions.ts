// Missions confiées par l'administrateur aux agents internes. La conversation reste dans son navigateur.
import type { MessageIA } from "./types";

export const MISSION_MAX = 6000;
const REPONSE_MAX = 8000;
const HISTORIQUE_MAX = 6;

// L'historique vient du navigateur : seuls les rôles et tailles attendus sont acceptés.
export function lireMission(brut: unknown): MessageIA[] | null {
  if (!Array.isArray(brut) || brut.length === 0 || brut.length > 200) return null;
  const recents = brut.slice(-(HISTORIQUE_MAX + 1));
  while (recents.length > 1 && recents[0]?.role === "assistant") recents.shift();
  const messages: MessageIA[] = [];
  for (const m of recents) {
    if (!m || typeof m.content !== "string" || !m.content.trim()) return null;
    if (m.role !== "user" && m.role !== "assistant") return null;
    if (m.content.length > (m.role === "user" ? MISSION_MAX : REPONSE_MAX)) return null;
    messages.push({ role: m.role, content: m.content });
  }
  return messages.at(-1)?.role === "user" ? messages : null;
}

const ERREURS: Record<string, string> = {
  arret: "Les requêtes payantes sont arrêtées. Autorise-les dans LEI Intelligence.",
  agent_inactif: "Cet agent est désactivé.",
  perimetre_requis: "Ce tuteur est réservé aux élèves et n'est pas encore en service.",
  cle_absente: "La clé du service IA n'est pas encore ajoutée sur le serveur.",
  http_401: "La clé du service IA est refusée. Vérifie-la.",
  http_402: "Le crédit du service IA est insuffisant.",
  modele_interdit: "Aucun modèle autorisé n'est attribué à cet agent.",
  modele_trop_long: "La demande est trop longue pour cet agent.",
  taille_invalide: "La demande est trop longue pour cet agent.",
  plafond_requete: "Cette demande dépasserait le coût maximal par requête. Raccourcis-la.",
  budget_global: "Le budget IA utilisable est épuisé. La réserve reste protégée.",
  budget_enveloppe: "Le budget des agents administratifs est épuisé.",
  budget_agent: "Cet agent a atteint son plafond du jour.",
  budget_utilisateur: "Tu as atteint ton plafond IA du jour.",
};
export const messageErreur = (code: string) =>
  ERREURS[code] ?? "L'agent n'a pas pu répondre. Réessaie dans un instant.";
