import type { SupabaseClient } from "@supabase/supabase-js";

export type Offre = "gratuit" | "standard" | "premium";
export type ExtraitCours = { id: string; title: string; extrait: string };

const OFFRES: Offre[] = ["gratuit", "standard", "premium"];
// La recherche en base ne connaît pas l'offre : on demande plus de cours, puis on écarte
// ceux que l'abonnement ne couvre pas.
const CANDIDATS = 20;

/**
 * Extraits de la bibliothèque que l'abonnement de l'élève autorise, du plus au moins pertinent.
 * Si l'offre d'un cours ne peut pas être vérifiée, il n'est pas transmis au tuteur.
 */
export async function chercherExtraitsAutorises(
  admin: Pick<SupabaseClient, "rpc" | "from">,
  recherche: { niveauId: number; question: string; offre: Offre; maximum: number; /** Matières payées avec LEI Spécial. */ speciales?: { toutes: number[]; premium: number[] } },
): Promise<ExtraitCours[]> {
  // L'offre Gratuit n'a pas accès à la bibliothèque, même par l'intermédiaire du tuteur.
  // LEI Spécial ouvre les cours de ses matières, au niveau payé, et aucun autre.
  const speciales = recherche.speciales ?? { toutes: [], premium: [] };
  const general: Offre[] = recherche.offre === "gratuit" ? [] : OFFRES.slice(0, OFFRES.indexOf(recherche.offre) + 1);
  if (!general.length && !speciales.toutes.length) return [];
  const { data, error } = await admin.rpc("search_course_passages", {
    p_level_id: recherche.niveauId,
    p_question: recherche.question,
    p_limit: CANDIDATS,
  });
  const trouves = (data ?? []) as ExtraitCours[];
  if (error) console.error("[tuteur] Recherche de cours indisponible:", error.code);
  if (error || trouves.length === 0) return [];

  const { data: permis, error: erreurOffre } = await admin
    .from("resources")
    .select("id, access_tier, subject_id")
    .in("id", trouves.map((cours) => cours.id))
    .eq("published", true);
  if (erreurOffre) {
    console.error("[tuteur] Vérification de l'offre des cours impossible:", erreurOffre.code);
    return [];
  }
  const autorises = new Set((permis ?? [])
    .filter((cours) => general.includes(cours.access_tier) || (cours.access_tier === "premium" ? speciales.premium : speciales.toutes).includes(cours.subject_id))
    .map((cours) => String(cours.id)));
  return trouves.filter((cours) => autorises.has(String(cours.id))).slice(0, recherche.maximum);
}
