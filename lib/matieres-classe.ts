import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { filtrerMatieresClasse } from "./regles-matieres-classe";

export type Matiere = { id: number; name: string; slug: string };

/** La classe et sa liste sont toutes deux nécessaires ; aucun repli vers toutes les matières. */
export async function matieresDeClasse(niveau: number): Promise<Matiere[]> {
  if (!Number.isSafeInteger(niveau) || niveau < 1) return [];
  const admin = createAdminClient();
  const [classe, liens] = await Promise.all([
    admin.from("levels").select("id, code").eq("id", niveau).maybeSingle(),
    admin.from("level_subjects").select("level_id, subject_id").eq("level_id", niveau),
  ]);
  if (classe.error || liens.error || !classe.data || !liens.data?.length) return [];
  const ids = liens.data.map((l) => l.subject_id);
  const matieres = await admin.from("subjects").select("id, name, slug").in("id", ids).order("name");
  return matieres.error ? [] : filtrerMatieresClasse(classe.data, matieres.data, liens.data);
}

export async function matiereDeLaClasse(niveau: number, matiere: number): Promise<boolean> {
  return (await matieresDeClasse(niveau)).some((m) => m.id === matiere);
}

/** Pour l’admin : les notes passées restent visibles même si une matière ne fait plus partie des choix. */
export async function matieresDuClassement(niveau: number, notees: string[]): Promise<Matiere[]> {
  const actuelles = await matieresDeClasse(niveau);
  const actuellesIds = new Set(actuelles.map((m) => m.id));
  const courantes = new Set(actuelles.map((m) => m.name));
  const noms = [...new Set(notees)].filter((n) => !courantes.has(n));
  if (!noms.length) return actuelles;
  const { data: anciennes } = await createAdminClient().from("subjects").select("id, name, slug").in("name", noms);
  return [...actuelles, ...(anciennes ?? []).filter((m) => !actuellesIds.has(m.id))].sort((a, b) => a.name.localeCompare(b.name, "fr"));
}
