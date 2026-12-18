/** Les options suivent le champ code, jamais un nom de classe ou un ancien résultat. */
export type ClasseMatieres = { id: number; code?: string | null };
export type LienClasseMatiere = { level_id: number; subject_id: number };
export type MatiereCatalogue = { id: number; slug?: string | null };

const NON_PROPOSEES: Readonly<Record<string, readonly string[]>> = {
  TLE_A: ["espagnol"],
  TLE_A2: ["allemand"],
  TLE_D: ["allemand"],
};

/** Les choix de l’école retirent des options, mais n'ajoutent pas de liens ou d’accès aux cours.
 * Terminale A1 et toute autre classe gardent leurs matières configurées.
 */
export function matiereActiveDansClasse(code: string | null | undefined, slug: string | null | undefined): boolean {
  return !code || !slug || !(NON_PROPOSEES[code.toUpperCase()] ?? []).includes(slug.toLowerCase());
}

export function filtrerMatieresClasse<T extends MatiereCatalogue>(
  classe: ClasseMatieres | null | undefined,
  matieres: readonly T[] | null | undefined,
  liens: readonly LienClasseMatiere[] | null | undefined,
): T[] {
  if (!classe || !Number.isSafeInteger(classe.id) || !matieres || !liens) return [];
  const ids = new Set(liens.filter((l) => l.level_id === classe.id).map((l) => l.subject_id));
  return matieres.filter((m) => ids.has(m.id) && matiereActiveDansClasse(classe.code, m.slug));
}
