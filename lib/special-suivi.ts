import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

const JOUR = 86_400_000;
const nom = (s: unknown) => ([s].flat()[0] as { name?: string } | undefined)?.name ?? "Matière";

export type SuiviMatiere = { id: number; matiere: string; niveau: "standard" | "premium"; fin: string; actif: boolean };

/** Matières scolaires LEI Spécial non annulées de ces élèves, au meilleur niveau en cours, avec la dernière date payée à ce niveau. */
export async function specialDesEleves(ids: string[]): Promise<Map<string, SuiviMatiere[]>> {
  const parEleve = new Map<string, SuiviMatiere[]>();
  if (!ids.length) return parEleve;
  const maintenant = Date.now();
  const { data } = await createAdminClient()
    .from("special_abonnements")
    .select("client_id, subject_id, niveau, fin, subjects(name)")
    .in("client_id", ids)
    .eq("parcours", "scolaire")
    .is("annule_le", null)
    .gt("fin", new Date(maintenant - 7 * JOUR).toISOString())
    .order("fin", { ascending: false });
  // Premium en cours d'abord, puis Standard, puis ce qui vient de finir.
  const rang = (a: { fin: string; niveau: string }) => (Date.parse(a.fin) <= maintenant ? 0 : a.niveau === "premium" ? 2 : 1);
  for (const a of [...(data ?? [])].sort((x, y) => rang(y) - rang(x))) {
    const liste = parEleve.get(a.client_id) ?? [];
    if (!liste.some((l) => l.id === a.subject_id))
      liste.push({ id: a.subject_id, matiere: nom(a.subjects), niveau: a.niveau, fin: a.fin, actif: Date.parse(a.fin) > maintenant });
    parEleve.set(a.client_id, liste);
  }
  return parEleve;
}

/** À signaler à l'élève : fin dans 3 jours au plus, ou passée depuis moins d'une semaine. */
export const aRenouveler = <T extends { fin: string }>(l: T[]) => l.filter((x) => Date.parse(x.fin) - Date.now() <= 3 * JOUR);
