import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import type { NotesMatiere, Participant } from "@/lib/classement";

export type EleveInscrit = Participant & { niveau: number; offre: string; /** Matières payées à part, en cours. */ actives: number[];
  /** Matières cochées à l'inscription, pas forcément payées. */ choisies: number[] };

/** Matières scolaires payées à part (LEI Spécial) et actives. */
export async function matieresSpeciales(eleveId: string): Promise<number[]> {
  const maintenant = new Date().toISOString();
  const { data } = await createAdminClient()
    .from("special_abonnements")
    .select("subject_id")
    .eq("client_id", eleveId)
    .eq("parcours", "scolaire")
    .is("annule_le", null)
    .lte("debut", maintenant)
    .gt("fin", maintenant);
  return (data ?? []).map((a) => a.subject_id);
}

/** Élèves inscrits dans la classe, ou sur toute la plateforme. La liste se met à jour toute seule. */
export async function elevesInscrits(niveau: number | null): Promise<EleveInscrit[] | null> {
  const { data, error } = await createAdminClient().rpc("classe_liste", { p_level: niveau });
  if (error) return null;
  type Ligne = { id: string; niveau: number; nom: string; classe: string; offre: string; actives: number[]; matieres: string[]; choisies: number[] };
  const eleves = (data as Ligne[]).map((e) => ({
    eleveId: e.id,
    nom: e.nom,
    classe: e.classe,
    niveau: e.niveau,
    offre: e.offre,
    actives: e.actives,
    choisies: e.choisies,
    special: e.offre === "gratuit" && e.matieres.length ? e.matieres.join(", ") : null,
  }));
  return eleves.sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

export type NiveauSujet = "standard" | "premium";
/** Même règle que examen_autorise : Premium a tout, Standard les sujets Standard, Spécial tous ceux de ses matières. */
export const suitLaMatiere = (e: EleveInscrit, matiere: number, sujet: NiveauSujet = "standard") =>
  e.offre === "premium" || (e.offre === "standard" && sujet === "standard") || e.actives.includes(matiere);
/** Matières de l'élève inscrit seulement pour certaines. null : il les suit toutes. */
export const matieresSuivies = (e: EleveInscrit): number[] | null =>
  e.offre !== "gratuit" ? null : e.actives.length ? e.actives : e.choisies.length ? e.choisies : null;
/** Élève qui n'est pas concerné par ce sujet : il ne doit rien en recevoir. */
export const venuPourAutreChose = (e: EleveInscrit, matiere: number, sujet: NiveauSujet = "standard") =>
  !suitLaMatiere(e, matiere, sujet) && (e.offre !== "gratuit" || !(matieresSuivies(e)?.includes(matiere) ?? true));

/**
 * Moyennes par élève et par matière : période en cours, ou un seul examen.
 * attente : compte aussi les notes de giga examen pas encore envoyées aux élèves.
 */
export async function notesClasse(niveau: number | null, examen: string | null = null, attente = false): Promise<NotesMatiere[] | null> {
  const { data, error } = await createAdminClient().rpc("classement_notes", { p_level: niveau, p_quiz: examen, p_caches: attente });
  return error ? null : (data as NotesMatiere[]);
}

export type ReglagesClassement = {
  public: boolean;
  coef_quiz: number;
  coef_examen: number;
  min_epreuves: number;
  recompense_active: boolean;
  recompense_offre: "standard" | "premium";
  recompense_jours: number;
  periode_debut: string;
};

export async function reglagesClassement(): Promise<ReglagesClassement | null> {
  const { data } = await createAdminClient()
    .from("classement_reglages")
    .select("public, coef_quiz, coef_examen, min_epreuves, recompense_active, recompense_offre, recompense_jours, periode_debut")
    .maybeSingle();
  return data as ReglagesClassement | null;
}
