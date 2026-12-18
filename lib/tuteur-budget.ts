import type { ReponseTuteur } from "./ia/tuteur.ts";
import type { MessageIA } from "./ia/types.ts";

type Tour = { role: string; content: string };
type Demande = {
  agentId: string;
  utilisateurId: string;
  question: string;
  texteJoint?: string;
  historique: MessageIA[];
};

// Le parcours historique assemble les références et la question avec ce séparateur.
// L'identité vient toujours de la session vérifiée par le serveur.
export async function repondreAvecBudget(
  demande: string,
  historique: Tour[],
  obtenirUtilisateur: () => Promise<string | null>,
  repondre: (demande: Demande) => Promise<ReponseTuteur>,
  noterUsage?: (usageId: string) => void,
): Promise<string> {
  const utilisateurId = await obtenirUtilisateur();
  if (!utilisateurId || !demande.trim() || demande.length > 50000) throw new Error("IA_INDISPONIBLE");

  const separateur = "\n\nQuestion de l'élève :\n";
  const position = demande.lastIndexOf(separateur);
  const avecReferences = position >= 0 && demande.startsWith("Documents de référence :\n");
  const question = (avecReferences ? demande.slice(position + separateur.length) : demande).trim();
  const texteJoint = avecReferences
    ? demande.slice("Documents de référence :\n".length, position).trim()
    : undefined;
  if (!question) throw new Error("IA_INDISPONIBLE");

  const messages: MessageIA[] = historique.slice(-7).flatMap((tour): MessageIA[] => {
    if ((tour.role !== "user" && tour.role !== "assistant") || !tour.content.trim()) return [];
    return [{ role: tour.role, content: tour.content.slice(-8000) }];
  });
  const resultat = await repondre({
    agentId: "athena",
    utilisateurId,
    question,
    texteJoint,
    historique: messages,
  });
  if (resultat.statut === "erreur") {
    if (resultat.code === "quota_portefeuille") throw new Error("TOKENS_INSUFFISANTS");
    if (/^(budget_|quota_)/.test(resultat.code)) throw new Error("TROP_DE_DEMANDES");
    throw new Error("IA_INDISPONIBLE");
  }
  if (resultat.statut === "reponse" && resultat.usageId) noterUsage?.(resultat.usageId);
  return resultat.texte;
}
