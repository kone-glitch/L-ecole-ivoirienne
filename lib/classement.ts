// Moyennes et classement d'une classe ou de la plateforme. Calcul seul, aucun accès à la base ici.

export type Participant = {
  eleveId: string;
  nom: string;
  classe: string;
  /** Matières de l'élève venu seulement pour elles. */
  special: string | null;
};
/** Moyennes sur 20 d'un élève dans une matière. */
export type NotesMatiere = {
  eleveId: string;
  matiere: string;
  quiz: number | null;
  nbQuiz: number;
  examen: number | null;
  nbExamens: number;
};
export type Coefs = { quiz: number; examen: number };
export type LigneClassement = Participant & { moyenne: number; rang: number; exAequo: boolean; epreuves: number };
export type Classement = { lignes: LigneClassement[]; moyenneClasse: number | null };

const arrondi = (n: number) => Math.round(n * 100) / 100;
const moyenne = (notes: number[]) => notes.reduce((s, n) => s + n, 0) / notes.length;

/** Quiz et examens réunis selon leurs coefficients. Sans note d'un côté, l'autre compte seul. */
export function moyenneMatiere(n: NotesMatiere, coefs: Coefs): number | null {
  const parts = [
    { note: n.quiz, coef: coefs.quiz },
    { note: n.examen, coef: coefs.examen },
  ].filter((p): p is { note: number; coef: number } => p.note !== null && p.coef > 0);
  if (!parts.length) return null;
  return parts.reduce((s, p) => s + p.note * p.coef, 0) / parts.reduce((s, p) => s + p.coef, 0);
}

/**
 * Moyenne sur 20 de chaque élève, puis rang. Chaque matière compte autant, quel que soit son nombre d'épreuves.
 * Un élève venu pour une seule matière est classé avec toute la classe, sur ses épreuves.
 * Deux élèves à égalité ont le même rang, et le rang suivant est sauté (1, 1, 3).
 */
export function classer(participants: Participant[], notes: NotesMatiere[], coefs: Coefs = { quiz: 1, examen: 1 }): Classement {
  const lignes = participants.flatMap((p) => {
    const siennes = notes.filter((n) => n.eleveId === p.eleveId);
    const matieres = siennes.map((n) => moyenneMatiere(n, coefs)).filter((m) => m !== null);
    if (!matieres.length) return [];
    const epreuves = siennes.reduce((s, n) => s + (coefs.quiz ? n.nbQuiz : 0) + (coefs.examen ? n.nbExamens : 0), 0);
    return [{ ...p, moyenne: arrondi(moyenne(matieres)), epreuves }];
  });
  lignes.sort((a, b) => b.moyenne - a.moyenne || a.nom.localeCompare(b.nom, "fr"));
  return {
    lignes: lignes.map((l) => ({
      ...l,
      rang: lignes.findIndex((x) => x.moyenne === l.moyenne) + 1,
      exAequo: lignes.filter((x) => x.moyenne === l.moyenne).length > 1,
    })),
    moyenneClasse: lignes.length ? arrondi(moyenne(lignes.map((l) => l.moyenne))) : null,
  };
}

/** Premier du classement parmi ceux qui ont fait assez d'épreuves. Plusieurs en cas d'égalité. */
export function premiers(classement: Classement, minEpreuves: number): LigneClassement[] {
  const retenus = classement.lignes.filter((l) => l.epreuves >= minEpreuves);
  return retenus.filter((l) => l.moyenne === retenus[0].moyenne);
}

export const rangLisible = (rang: number, exAequo = false) => `${rang === 1 ? "1er" : `${rang}e`}${exAequo ? " ex æquo" : ""}`;

/** Nom montré aux autres élèves : « KONE Awa Marie » devient « KONE A. M. ». */
export function nomCourt(nom: string): string {
  const [premier, ...autres] = nom.trim().split(/\s+/);
  return [premier, ...autres.map((m) => `${m[0].toLocaleUpperCase("fr")}.`)].join(" ");
}

/** Fichier lisible par Excel : séparateur « ; » et accents. Un nom ne peut pas devenir une formule. */
export function fichierExcel(lignes: (string | number)[][]): string {
  const cellule = (v: string | number) => {
    const t = typeof v === "number" ? String(v).replace(".", ",") : /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return `"${t.replace(/"/g, '""')}"`;
  };
  return "\uFEFF" + lignes.map((l) => l.map(cellule).join(";")).join("\r\n");
}
