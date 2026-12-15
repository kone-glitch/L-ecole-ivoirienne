// Seul chemin pour qu'un tuteur réponde à un élève. Ordre immuable :
// contrôle sans IA, classement, réponse, vérification de la réponse, puis affichage.
// Une photo, un document ou une délégation entre agents passe par ce même chemin.
import {
  MESSAGES,
  consigneClassement,
  consigneVerification,
  controler,
  estConforme,
  lireClassement,
  type Motif,
  type Programme,
} from "./perimetre.ts";
import type { Executer, MessageIA } from "./types";

export type ReponseTuteur =
  | { statut: "reponse"; texte: string; tronque: boolean; notionId: number }
  | { statut: "refus"; motif: Motif; texte: string }
  | { statut: "erreur"; code: string };

export function creerTuteur({
  executer,
  programmeDe,
  noterRefus,
  bloquer,
}: {
  executer: Executer;
  // Lu en base à partir du compte connecté : jamais fourni par le navigateur.
  programmeDe: (utilisateurId: string) => Promise<Programme | null>;
  noterRefus: (d: { agentId: string; utilisateurId: string; motif: Motif }) => Promise<void>;
  bloquer: (usageId: string) => Promise<void>;
}) {
  return async function repondre(demande: {
    agentId: string;
    utilisateurId: string;
    question: string;
    // Texte lu dans une photo ou un document de l'élève : soumis aux mêmes contrôles.
    texteJoint?: string;
    historique?: MessageIA[];
    notionPrecedente?: number | null;
  }): Promise<ReponseTuteur> {
    const { agentId, utilisateurId } = demande;
    const refuser = async (motif: Motif): Promise<ReponseTuteur> => {
      await noterRefus({ agentId, utilisateurId, motif }).catch(() => console.error("[ia] refus non journalisé"));
      return { statut: "refus", motif, texte: MESSAGES[motif] };
    };

    const contenu = [demande.question, demande.texteJoint].filter((t) => t?.trim()).join("\n\n");
    if (!contenu) return { statut: "erreur", code: "demande_vide" };

    const programme = await programmeDe(utilisateurId);
    const precedente = demande.notionPrecedente ?? null;
    let decision = controler(contenu, programme, precedente);
    if (decision.statut === "refus") return refuser(decision.motif);
    if (!programme) return refuser("programme_absent");

    if (decision.statut === "a_classer") {
      const encours = programme.notions.find((n) => n.id === precedente);
      const classement = await executer({
        agentId,
        utilisateurId,
        controle: consigneClassement(programme),
        messages: [
          { role: "user", content: `${encours ? `Leçon en cours : ${encours.id}\n` : ""}Question :\n<<<\n${contenu}\n>>>` },
        ],
      });
      if (!classement.ok) return { statut: "erreur", code: classement.code };
      decision = lireClassement(classement.texte, programme);
      if (decision.statut === "refus") return refuser(decision.motif);
    }

    const perimetre = { niveau: programme.niveau, notion: decision.notion };
    const reponse = await executer({
      agentId,
      utilisateurId,
      perimetre,
      messages: [
        // L'historique ne peut pas apporter de nouvelles règles.
        ...(demande.historique ?? []).filter((m) => m.role !== "system"),
        { role: "user", content: contenu },
      ],
    });
    if (!reponse.ok) return { statut: "erreur", code: reponse.code };

    const verification = await executer({
      agentId,
      utilisateurId,
      controle: consigneVerification(perimetre),
      messages: [{ role: "user", content: `Réponse à vérifier :\n<<<\n${reponse.texte}\n>>>` }],
    });
    if (!verification.ok || !estConforme(verification.texte)) {
      // Réponse jamais affichée et non décomptée à l'élève ; son coût reste dans le budget.
      await bloquer(reponse.usageId).catch(() => console.error("[ia] blocage non enregistré", reponse.usageId));
      return verification.ok ? refuser("hors_programme") : { statut: "erreur", code: verification.code };
    }
    return { statut: "reponse", texte: reponse.texte, tronque: reponse.tronque, notionId: decision.notion.id };
  };
}
