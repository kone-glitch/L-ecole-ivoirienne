import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

export type Matiere = { id: number; name: string };

/** Vrai si la matière est enseignée dans cette classe. Sans réglage pour la classe : toutes sont acceptées. */
export async function matiereDeLaClasse(niveau: number, matiere: number): Promise<boolean> {
  const { data, error } = await createAdminClient().from("level_subjects").select("subject_id").eq("level_id", niveau);
  return !error && (!data.length || data.some((l) => l.subject_id === matiere));
}

/** Matières de la classe, plus celles où un élève a déjà une note. Sans réglage pour la classe : toutes. */
export async function matieresDeClasse(niveau: number, notees: string[] = []): Promise<Matiere[]> {
  const admin = createAdminClient();
  const [{ data: matieres }, { data: liens }] = await Promise.all([
    admin.from("subjects").select("id, name").order("name"),
    admin.from("level_subjects").select("subject_id").eq("level_id", niveau),
  ]);
  const ids = new Set((liens ?? []).map((l) => l.subject_id));
  return (matieres ?? []).filter((m) => !ids.size || ids.has(m.id) || notees.includes(m.name));
}
