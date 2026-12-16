import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import type { NotesMatiere, Participant } from "@/lib/classement";

export type EleveInscrit = Participant & { niveau: number; offre: string; /** Matières payées à part, en cours. */ actives: number[];
  /** Parmi elles, celles payées en Premium. */ premium: number[];
  /** Matières cochées à l'inscription, pas forcément payées. */ choisies: number[] };

/** Systèmes que l'administration ouvre ou ferme pour LEI Spécial (special_config). */
export const SYSTEMES_SPECIAL = ["bibliotheque", "quiz_examens", "cours_du_jour", "telechargements"] as const;
export type SystemeSpecial = (typeof SYSTEMES_SPECIAL)[number];

/** Réglage illisible : fermé. La base applique la même règle (special_ouvre). */
async function systemeOuvert(systeme: SystemeSpecial): Promise<boolean> {
  const { data } = await createAdminClient().from("special_config").select(SYSTEMES_SPECIAL.join(", ")).maybeSingle();
  return (data as unknown as Record<SystemeSpecial, boolean> | null)?.[systeme] === true;
}

/** Offres qui comprennent ce système, pour les messages : LEI Spécial n'est cité que s'il est en vente et l'ouvre. */
export async function offresAvec(systeme: SystemeSpecial): Promise<string> {
  const { data } = await createAdminClient().from("special_config").select("vente_ouverte").maybeSingle();
  return data?.vente_ouverte && (await systemeOuvert(systeme)) ? "Standard, Premium et LEI Spécial" : "Standard et Premium";
}

/** Matières payées à part : toutes, et celles payées en Premium. */
export type MatieresPayees = { toutes: number[]; premium: number[] };
/** Même règle que special_ouvre : un contenu Premium demande le niveau Premium dans sa matière. */
export const specialOuvre = (m: MatieresPayees, matiere: number, contenu: string | null = "standard") =>
  (contenu === "premium" ? m.premium : m.toutes).includes(matiere);

/** Matières scolaires payées à part (LEI Spécial) et actives. Avec un système : seulement s'il est ouvert au Spécial. */
export async function matieresSpeciales(eleveId: string, systeme?: SystemeSpecial): Promise<MatieresPayees> {
  const maintenant = new Date().toISOString();
  const { data } = await createAdminClient()
    .from("special_abonnements")
    .select("subject_id, niveau")
    .eq("client_id", eleveId)
    .eq("parcours", "scolaire")
    .is("annule_le", null)
    .lte("debut", maintenant)
    .gt("fin", maintenant);
  if (!data?.length || (systeme && !(await systemeOuvert(systeme)))) return { toutes: [], premium: [] };
  const uniques = (l: typeof data) => [...new Set(l.map((a) => a.subject_id as number))];
  return { toutes: uniques(data), premium: uniques(data.filter((a) => a.niveau === "premium")) };
}

/**
 * Droit de télécharger : réglage de l'offre générale, ou matière payée avec LEI Spécial.
 * matiere : celle du document. Sans ce paramètre : les conversations de l'élève lui-même.
 */
export async function peutTelecharger(utilisateurId: string, matiere?: number | null): Promise<boolean> {
  const admin = createAdminClient();
  const { data: offre } = await admin.rpc("current_tier", { p_user: utilisateurId });
  const { data: limites } = await admin.from("tier_limits").select("can_download").eq("tier", offre ?? "gratuit").maybeSingle();
  if (limites?.can_download) return true;
  if (matiere === null) return false;
  const { toutes: payees } = await matieresSpeciales(utilisateurId, "telechargements");
  return matiere === undefined ? payees.length > 0 : payees.includes(matiere);
}

/** Élèves inscrits dans la classe, ou sur toute la plateforme. La liste se met à jour toute seule. */
export async function elevesInscrits(niveau: number | null): Promise<EleveInscrit[] | null> {
  const [{ data, error }, quizOuverts] = await Promise.all([
    createAdminClient().rpc("classe_liste", { p_level: niveau }),
    systemeOuvert("quiz_examens"),
  ]);
  if (error) return null;
  type Ligne = { id: string; niveau: number; nom: string; classe: string; offre: string; actives: number[]; premium: number[]; matieres: string[]; choisies: number[] };
  const eleves = (data as Ligne[]).map((e) => ({
    eleveId: e.id,
    nom: e.nom,
    classe: e.classe,
    niveau: e.niveau,
    offre: e.offre,
    // Quiz et examens fermés au Spécial : ces élèves n'y sont pas attendus.
    actives: quizOuverts ? e.actives : [],
    premium: quizOuverts ? e.premium : [],
    choisies: e.choisies,
    special: e.offre === "gratuit" && e.matieres.length ? e.matieres.join(", ") : null,
  }));
  return eleves.sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

export type NiveauSujet = "standard" | "premium";
/** Même règle que examen_autorise : Premium a tout, Standard les sujets Standard, Spécial ceux de ses matières, au niveau payé. */
export const suitLaMatiere = (e: EleveInscrit, matiere: number, sujet: NiveauSujet = "standard") =>
  e.offre === "premium" || (e.offre === "standard" && sujet === "standard") || (sujet === "premium" ? e.premium : e.actives).includes(matiere);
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
