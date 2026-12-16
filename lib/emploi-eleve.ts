import "server-only";

import { cache } from "react";
import { dateDuJour, ilYA, type MatiereSuivie, type Seance } from "@/lib/emploi-du-temps";
import { createAdminClient } from "@/lib/supabase/admin";

export type CreneauLu = { jour: number; heure: string; subject_id: number; matiere: string };
export type EmploiEleve = {
  maintenant: Date;
  /** Vide : l'offre ne comprend pas l'emploi du temps. */
  matieres: MatiereSuivie[];
  emploi: { heure: string; jours: number[]; modifie_le: string } | null;
  creneaux: CreneauLu[];
  /** Les 4 dernières semaines, du plus récent au plus ancien. */
  seances: Seance[];
  /** La classe ou les matières payées ne sont plus celles de l'emploi du temps. */
  change: boolean;
};

const nom = (s: unknown) => ([s].flat()[0] as { name?: string } | undefined)?.name ?? "Matière";

/** Matières que l'élève suit. null : lecture impossible. */
export async function matieresSuivies(eleveId: string): Promise<MatiereSuivie[] | null> {
  const { data, error } = await createAdminClient().rpc("cours_matieres", { p_student: eleveId });
  return error ? null : (data as MatiereSuivie[]);
}

/**
 * Emploi du temps et cours d'un élève. La page appelante a déjà vérifié que c'est lui, ou l'enfant de ce parent.
 * null : lecture impossible.
 */
export const lireEmploi = cache(async (eleveId: string): Promise<EmploiEleve | null> => {
  const admin = createAdminClient();
  // Crée les cours d'aujourd'hui s'ils n'existent pas encore.
  const { error: preparation } = await admin.rpc("seances_du_jour", { p_student: eleveId });
  if (preparation) return null;
  const maintenant = new Date();
  const [matieres, emploi, creneaux, seances] = await Promise.all([
    matieresSuivies(eleveId),
    admin.from("emplois_du_temps").select("heure, jours, modifie_le").eq("student_id", eleveId).maybeSingle(),
    admin
      .from("emploi_creneaux")
      .select("jour, heure, subject_id, subjects(name)")
      .eq("student_id", eleveId)
      .order("jour")
      .order("heure"),
    admin
      .from("seances_cours")
      .select("id, jour, heure, subject_id, titre, etat, commence_le, conversation_id, subjects(name)")
      .eq("student_id", eleveId)
      .gte("jour", ilYA(28, maintenant))
      .order("jour", { ascending: false })
      .order("heure", { ascending: false }),
  ]);
  if (!matieres || emploi.error || creneaux.error || seances.error) return null;
  const prevues = new Set((creneaux.data ?? []).map((c) => c.subject_id));
  return {
    maintenant,
    matieres,
    emploi: emploi.data,
    creneaux: (creneaux.data ?? []).map(({ subjects, ...c }) => ({ ...c, matiere: nom(subjects) })),
    seances: (seances.data ?? []).map(({ subjects, ...s }) => ({ ...s, matiere: nom(subjects) })),
    change:
      Boolean(emploi.data) &&
      matieres.length > 0 &&
      (matieres.length !== prevues.size || matieres.some((m) => !prevues.has(m.subject_id))),
  };
});

/** Cours d'aujourd'hui, dans l'ordre. Une matière qui n'est plus suivie ne peut plus être commencée. */
export function coursDuJour(e: EmploiEleve): Seance[] {
  const jour = dateDuJour(e.maintenant);
  const suivies = new Set(e.matieres.map((m) => m.subject_id));
  return e.seances.filter((s) => s.jour === jour && (s.etat !== "a_faire" || suivies.has(s.subject_id))).reverse();
}
