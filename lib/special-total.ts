// Total affiché avant la création du compte. Même calcul que special_devis, qui reste seul juge du montant payé.
export type Reduction = { nom: string; pct: number; min_matieres: number };
export type TarifClasse = { subject_id: number; formule_id: number; formule: string; duree_jours: number; prix_xof: number };

// La commande Spécial accepte au maximum 20 lignes distinctes.
export const MAX_MATIERES_SPECIAL = 20;
export type FormuleClasse = Pick<TarifClasse, "formule_id" | "formule" | "duree_jours">;

export function formulesClasse(tarifs: TarifClasse[]): FormuleClasse[] {
  const formules = new Map<number, FormuleClasse>();
  for (const t of tarifs) formules.set(t.formule_id, { formule_id: t.formule_id, formule: t.formule, duree_jours: t.duree_jours });
  return [...formules.values()].sort((a, b) => a.duree_jours - b.duree_jours || a.formule_id - b.formule_id);
}

export function prixMatiere(tarifs: TarifClasse[], matiere: number, formule: number | undefined): number | undefined {
  return tarifs.find((t) => t.subject_id === matiere && t.formule_id === formule)?.prix_xof;
}

export function formuleDisponible(tarifs: TarifClasse[], formule: number, matieres: number[]): boolean {
  return matieres.every((m) => prixMatiere(tarifs, m, formule) !== undefined);
}

export function totalSpecial(prix: number[], reductions: Reduction[]): { total: number; reduction: Reduction | null } {
  if (!prix.length) return { total: 0, reduction: null };
  const reduction = reductions.filter((r) => r.min_matieres <= prix.length).sort((a, b) => b.pct - a.pct)[0] ?? null;
  const somme = prix.reduce((s, p) => s + p, 0);
  // Le pourcentage SQL a deux décimales. Calcul en centièmes pour éviter les arrondis flottants.
  const centiemes = Math.round((reduction?.pct ?? 0) * 100);
  return { total: Math.max(200, Math.ceil(somme * (10000 - centiemes) / 50000) * 5), reduction };
}
