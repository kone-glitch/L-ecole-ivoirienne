import type { Niveau } from "./special-regles";

// Total affiché avant la création du compte. Même calcul que special_devis, qui reste seul juge du montant payé.
export type Reduction = { nom: string; pct: number; min_matieres: number };
export type TarifClasse = { subject_id: number; formule_id: number; formule: string; niveau: Niveau; duree_jours: number; questions_jour?: number; prix_xof: number };

// La commande Spécial accepte au maximum 20 lignes distinctes.
export const MAX_MATIERES_SPECIAL = 20;

export const dureesProposees = (tarifs: { duree_jours: number }[]) => [...new Set(tarifs.map((t) => t.duree_jours))].sort((a, b) => a - b);

/** Tarif d'une matière pour un niveau et une durée. Deux formules identiques : la première créée. */
export const tarifMatiere = <T extends Pick<TarifClasse, "subject_id" | "formule_id" | "niveau" | "duree_jours">>(
  tarifs: T[], matiere: number, niveau: Niveau, duree: number | undefined,
): T | undefined => tarifs.filter((t) => t.subject_id === matiere && t.niveau === niveau && t.duree_jours === duree).sort((a, b) => a.formule_id - b.formule_id)[0];

/** Questions par jour de chaque niveau, si elles sont les mêmes dans toutes ses formules. */
export function questionsNiveaux(tarifs: { niveau: Niveau; questions_jour?: number }[]): Partial<Record<Niveau, number>> {
  const de = (n: Niveau) => {
    const v = new Set(tarifs.filter((t) => t.niveau === n).map((t) => t.questions_jour));
    return v.size === 1 ? [...v][0] : undefined;
  };
  return { standard: de("standard"), premium: de("premium") };
}

export function totalSpecial(prix: number[], reductions: Reduction[]): { total: number; reduction: Reduction | null } {
  if (!prix.length) return { total: 0, reduction: null };
  const reduction = reductions.filter((r) => r.min_matieres <= prix.length).sort((a, b) => b.pct - a.pct)[0] ?? null;
  const somme = prix.reduce((s, p) => s + p, 0);
  // Le pourcentage SQL a deux décimales. Calcul en centièmes pour éviter les arrondis flottants.
  const centiemes = Math.round((reduction?.pct ?? 0) * 100);
  return { total: Math.max(200, Math.ceil(somme * (10000 - centiemes) / 50000) * 5), reduction };
}

/** Prix affichables avant le choix de la classe : seulement ceux qui sont identiques dans toutes les classes. */
export function tarifsCommuns(classes: { matieres: number[]; tarifs: TarifClasse[] }[]): TarifClasse[] {
  const formules = [...new Set(classes.flatMap((c) => c.tarifs.map((t) => t.formule_id)))];
  const communs = new Map<string, TarifClasse | null>();
  for (const c of classes)
    for (const matiere of c.matieres)
      for (const f of formules) {
        const cle = `${matiere}|${f}`;
        const tarif = c.tarifs.find((t) => t.subject_id === matiere && t.formule_id === f);
        const vu = communs.get(cle);
        communs.set(cle, tarif && (vu === undefined || vu?.prix_xof === tarif.prix_xof) ? tarif : null);
      }
  return [...communs.values()].filter((t) => t !== null);
}
