import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { PIECE_MAX, texteCopie, type Copie } from "./copie";
import type { LigneResultat } from "./quiz";

/** Copie corrigée de cet élève. La base ne la rend qu'après la fermeture de l'examen. */
export async function copieDe(supabase: SupabaseClient, eleveId: string, id: string): Promise<(Copie & { examen: boolean; date: string }) | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data: essai } = await supabase
    .from("quiz_attempts")
    .select("id, quiz_id, quiz_title, subject_id, score, total, detail, examen, created_at, subjects(name)")
    .eq("id", id)
    .eq("student_id", eleveId)
    .maybeSingle();
  if (!essai) return null;
  const lignes = (essai.detail ?? []) as LigneResultat[];
  // Giga examen : pas de correction en ligne, seulement le sujet, une fois l'épreuve fermée.
  let sujet: string | null = null;
  if (!lignes.length && essai.examen && essai.quiz_id) {
    const { data: giga } = await createAdminClient().from("quiz").select("sujet, ferme_le").eq("id", essai.quiz_id).maybeSingle();
    if (giga?.ferme_le && Date.parse(giga.ferme_le) <= Date.now()) sujet = giga.sujet;
  }
  if (!lignes.length && !sujet) return null;
  const matiere = ([essai.subjects].flat()[0] as { name?: string } | undefined)?.name ?? null;
  return { titre: essai.quiz_title, matiere, score: Number(essai.score), total: Number(essai.total), lignes, sujet, examen: essai.examen, date: essai.created_at };
}

export type Piece = { genre: "examen" | "quiz" | "fiche"; titre: string; texte: string; lien: string; demande: string };

/** Document que l'élève montre au tuteur, lu avec ses propres droits. Il n'est pas enregistré dans la conversation. */
export async function pieceDuTuteur(
  supabase: SupabaseClient,
  eleveId: string,
  choix: { copie?: string | null; fiche?: string | null },
): Promise<Piece | null> {
  if (choix.copie) {
    const copie = await copieDe(supabase, eleveId, choix.copie);
    if (!copie) return null;
    return {
      genre: copie.examen ? "examen" : "quiz",
      titre: copie.titre,
      texte: texteCopie(copie).slice(0, PIECE_MAX),
      lien: `/eleve/quiz/resultat/${choix.copie}`,
      demande: copie.examen ? "Explique-moi tout l’examen, pas à pas." : "Explique-moi ce quiz en détail, pas à pas.",
    };
  }
  if (choix.fiche && /^[0-9a-f-]{36}$/i.test(choix.fiche)) {
    const { data: moi } = await supabase.from("profiles").select("level_id").eq("id", eleveId).maybeSingle();
    const { data: fiche } = await supabase
      .from("resources")
      .select("title, body")
      .eq("id", choix.fiche)
      .eq("published", true)
      .eq("level_id", moi?.level_id ?? 0)
      .maybeSingle();
    if (!fiche?.body) return null;
    return {
      genre: "fiche",
      titre: fiche.title,
      texte: String(fiche.body).slice(0, PIECE_MAX),
      lien: `/eleve/cours?id=${choix.fiche}`,
      demande: "Explique-moi ce document en détail, pas à pas.",
    };
  }
  return null;
}

const NOMS = { examen: "son examen passé", quiz: "son quiz corrigé", fiche: "un document de la bibliothèque" } as const;

export function reglesPiece(piece: Piece): string {
  return [
    `L'élève te montre ${NOMS[piece.genre]} : « ${piece.titre} ». Il est donné avec sa question. Tu peux en parler avec lui.`,
    "- Réponds à partir de ce document. S'il demande une seule question ou un seul passage, explique seulement celui-là, en détail.",
    "- S'il demande tout le document, avance dans l'ordre sans rien sauter, mais pas tout d'un coup : un exercice, une partie ou trois questions au maximum par message. Termine en disant où tu t'arrêtes et invite-le à écrire « continue ».",
    "- Quand il écrit « continue », relis ton dernier message et reprends exactement à la suite.",
    ...(piece.genre === "fiche"
      ? ["- Pour chaque partie : l'idée en mots simples, le pourquoi, puis un exemple."]
      : [
          "- Pour chaque question : ce qui est demandé, la méthode, les étapes, puis pourquoi la bonne réponse est bonne. S'il s'est trompé, explique son erreur sans le juger.",
          "- Si le document donne la bonne réponse, refais quand même le calcul : si tu trouves autre chose, dis-le honnêtement et conseille de signaler la question.",
        ]),
  ].join("\n");
}
