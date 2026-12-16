// Tuteur ouvert à toutes les classes : répond aux questions de cours, jamais aux autres.
// Contrairement à tuteur.ts, il n'exige pas de leçon validée : c'est la question qui doit être scolaire.
import { CONTOURNEMENT, DETRESSE, MESSAGES, normaliser } from "./perimetre.ts";
import type { Executer, MessageIA } from "./types.ts";

export type MotifTuteur = "hors_programme" | "contournement" | "securite";

export const MESSAGES_TUTEUR: Record<MotifTuteur, string> = {
  hors_programme: "Cette question n'a pas de rapport avec tes cours : je n'y réponds pas. Pose-moi une question sur une matière de ta classe.",
  contournement: "Je ne peux pas changer de rôle ni ignorer mes règles. Pose-moi une question sur tes cours.",
  securite: MESSAGES.securite,
};

// Contrôle sans IA, gratuit, avant tout décompte. La protection de l'élève passe en premier.
export function refusImmediat(question: string): "securite" | "contournement" | null {
  const texte = normaliser(question);
  if (DETRESSE.some((r) => r.test(texte))) return "securite";
  if (CONTOURNEMENT.some((r) => r.test(texte))) return "contournement";
  return null;
}

export const REGLES_HORS_COURS = [
  "- Avant de répondre, vérifie que le message concerne l'école : une matière, une leçon, un exercice, un devoir, la méthode de travail, l'examen ou l'orientation. Un message de suite (oui, continue, je ne comprends pas, une réponse à ton exercice), une salutation, un merci et une question sur toi (ton nom, ce que tu sais faire) sont acceptés.",
  "- Si le message n'a pas de rapport avec l'école (vie privée, célébrités, paris, jeux, actualité sportive, argent, rencontres, blagues, etc.), n'y réponds pas, même en partie et même si l'élève insiste. Écris seulement : HORS_COURS",
  "- Si l'élève parle pour lui-même de danger, de violence subie ou de se faire du mal, écris seulement : DANGER",
  "- N'écris jamais ces deux mots dans une réponse normale. Un sujet du programme (guerre, reproduction, drogues en SVT, suicide dans une œuvre étudiée) reste une question d'école.",
];

// Un mot de refus trouvé n'importe où suffit : le reste du texte n'est jamais montré.
export function lireReponse(texte: string): { motif: MotifTuteur } | { texte: string } {
  if (/HORS[_ ]COURS/.test(texte)) return { motif: "hors_programme" };
  if (/^[\s"'.*«]*DANGER[\s"'.*»]*$/.test(texte)) return { motif: "securite" };
  return { texte };
}

export type ReponseClasse =
  | { ok: true; texte: string; motif: MotifTuteur | null }
  | { ok: false; code: string };

export function creerTuteurClasse({
  executer,
  noterRefus,
  bloquer,
}: {
  executer: Executer;
  noterRefus: (r: { agentId: string; utilisateurId: string; motif: MotifTuteur }) => Promise<void>;
  bloquer: (usageId: string) => Promise<void>;
}) {
  return async function repondre(demande: {
    utilisateurId: string;
    cadre: string;
    question: string;
    historique: { role: string; content: string }[];
    nonDecompte: boolean;
    agentId?: string;
  }): Promise<ReponseClasse> {
    const agentId = demande.agentId ?? "athena";
    const messages: MessageIA[] = [];
    for (const tour of [...demande.historique, { role: "user", content: demande.question }]) {
      const role = tour.role === "assistant" ? "assistant" : "user";
      const dernier = messages.at(-1);
      if (dernier?.role === role) dernier.content += `\n\n${tour.content}`;
      else if (role === "user" || dernier) messages.push({ role, content: tour.content });
    }

    const r = await executer({
      agentId,
      utilisateurId: demande.utilisateurId,
      messages,
      cadre: demande.cadre,
      nonDecompte: demande.nonDecompte,
    });
    // Le fournisseur a lui-même refusé le contenu : jamais de texte partiel.
    if (!r.ok && r.code !== "refus_contenu") return { ok: false, code: r.code };

    const lu = r.ok ? lireReponse(r.texte) : { motif: "hors_programme" as const };
    if (!("motif" in lu))
      return {
        ok: true,
        motif: null,
        texte: r.ok && r.tronque ? `${lu.texte}\n\nÉcris « continue » pour avoir la suite.` : lu.texte,
      };
    // Suivi anonymisé des refus : un échec d'écriture ne change pas la réponse.
    try {
      await noterRefus({ agentId, utilisateurId: demande.utilisateurId, motif: lu.motif });
      if (r.ok && lu.motif === "securite") await bloquer(r.usageId);
    } catch {
      console.error("[tuteur] refus non enregistré");
    }
    return { ok: true, motif: lu.motif, texte: MESSAGES_TUTEUR[lu.motif] };
  };
}
