// Bilan des quiz d'un élève. Calcul seul, aucun accès à la base ici.

/** Petit bilan gardé pour toujours. « notions » compte les réponses fausses ou sautées. */
export type BilanCopie = { justes: number; fausses: number; sautees: number; notions: Record<string, number> };
export type Tendance = "hausse" | "baisse" | "stable";

export type Essai = {
  id: string;
  quizId: string | null;
  titre: string;
  matiere: string;
  score: number;
  total: number;
  date: string;
  examen?: boolean;
  categorie?: TypeNote;
  bilan?: BilanCopie | null;
};

export type NotionARevoir = { notion: string; matiere: string; erreurs: number };
export type BilanMatiere = { matiere: string; quiz: number; moyenne: number; fausses: number; sautees: number; tendance: Tendance | null };

const cle = (e: Essai) => e.quizId ?? `titre:${e.categorie ?? e.examen}:${e.matiere}:${e.titre}`;
export const sur20 = (score: number, total: number) => (total > 0 ? (score / total) * 20 : 0);
const arrondi = (n: number) => Math.round(n * 10) / 10;
const moyenne = (essais: Essai[]) => arrondi(essais.reduce((s, e) => s + sur20(e.score, e.total), 0) / essais.length);

/** Essais du plus récent au plus ancien. */
export function trier(essais: Essai[]): Essai[] {
  return [...essais].sort((a, b) => b.date.localeCompare(a.date));
}

/** Dernier essai de chaque quiz, du plus récent au plus ancien. */
export function derniersEssais(essais: Essai[]): Essai[] {
  const vus = new Set<string>();
  return trier(essais).filter((e) => !vus.has(cle(e)) && vus.add(cle(e)));
}

/** Moyennes sur 20, calculées avec la dernière note de chaque quiz. */
export function bilan(essais: Essai[]): { moyenne: number | null; quiz: number; essais: number; matieres: BilanMatiere[] } {
  const derniers = derniersEssais(essais);
  const groupes = new Map<string, Essai[]>();
  for (const e of derniers) groupes.set(e.matiere, [...(groupes.get(e.matiere) ?? []), e]);
  return {
    moyenne: derniers.length ? moyenne(derniers) : null,
    quiz: derniers.length,
    essais: essais.length,
    matieres: [...groupes]
      .map(([matiere, liste]) => ({
        matiere,
        quiz: liste.length,
        moyenne: moyenne(liste),
        fausses: liste.reduce((s, e) => s + (e.bilan?.fausses ?? 0), 0),
        sautees: liste.reduce((s, e) => s + (e.bilan?.sautees ?? 0), 0),
        tendance: tendance(essais.filter((e) => e.matiere === matiere)),
      }))
      .sort((a, b) => a.matiere.localeCompare(b.matiere, "fr")),
  };
}

/** Écart sur 20 avec l'essai précédent du même quiz ; null au premier essai. */
export function progres(essais: Essai[]): Map<string, number | null> {
  const resultat = new Map<string, number | null>();
  const precedent = new Map<string, Essai>();
  for (const e of trier(essais).reverse()) {
    const avant = precedent.get(cle(e));
    resultat.set(e.id, avant ? arrondi(sur20(e.score, e.total) - sur20(avant.score, avant.total)) : null);
    precedent.set(cle(e), e);
  }
  return resultat;
}

/**
 * Notions encore ratées au dernier essai de chaque quiz, les plus ratées d'abord.
 * Un quiz refait sans faute fait donc disparaître ses notions de la liste.
 */
export function notionsFragiles(essais: Essai[]): NotionARevoir[] {
  const notions = new Map<string, NotionARevoir>();
  for (const { matiere, bilan } of derniersEssais(essais))
    for (const [notion, erreurs] of Object.entries(bilan?.notions ?? {})) {
      const id = `${matiere}|${notion.toLocaleLowerCase("fr")}`;
      const n = notions.get(id) ?? { notion, matiere, erreurs: 0 };
      n.erreurs += erreurs;
      notions.set(id, n);
    }
  return [...notions.values()].sort((a, b) => b.erreurs - a.erreurs || a.notion.localeCompare(b.notion, "fr"));
}

/**
 * Compare les notes récentes d'une matière à celles d'avant, sur les 6 dernières.
 * Moins d'un point d'écart sur 20 : stable. Une seule note : aucune conclusion.
 */
export function tendance(essais: Essai[]): Tendance | null {
  const notes = trier(essais).filter((e) => e.total > 0).slice(0, 6).map((e) => sur20(e.score, e.total));
  if (notes.length < 2) return null;
  const milieu = Math.ceil(notes.length / 2);
  const moy = (liste: number[]) => liste.reduce((s, n) => s + n, 0) / liste.length;
  const ecart = moy(notes.slice(0, milieu)) - moy(notes.slice(milieu));
  return ecart >= 1 ? "hausse" : ecart <= -1 ? "baisse" : "stable";
}

const compte = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;
/** « 3 fausses, 2 sautées », ou null s'il n'y en a pas. */
export function erreursLisibles(b: Pick<BilanCopie, "fausses" | "sautees">): string | null {
  return [b.fausses ? compte(b.fausses, "fausse") : "", b.sautees ? compte(b.sautees, "sautée") : ""].filter(Boolean).join(", ") || null;
}
/** « 12 justes, 3 fausses, 2 sautées ». */
export const bilanLisible = (b: BilanCopie) => [compte(b.justes, "juste"), erreursLisibles(b)].filter(Boolean).join(", ");

export type Epreuve = {
  id: string;
  titre: string;
  matiere: string;
  matiereId: number;
  offre: string;
  publie: boolean;
  examen: boolean;
  giga: boolean;
  creeLe: string;
  ouvreLe: string | null;
  fermeLe: string | null;
  /** Giga examen : date d'envoi des notes aux élèves. */
  notesLe: string | null;
  devoir?: boolean;
};

/**
 * Examens fermés sans participation, puis quiz ouverts jamais faits, du plus récent au plus ancien.
 * Une épreuve verrouillée n'est pas comptée : l'élève n'a peut-être pas pu l'ouvrir.
 */
export function pasFaits(
  epreuves: Epreuve[],
  faits: Set<string>,
  peut: (matiere: number, offre: string) => boolean,
  inscritLe: string | null,
  maintenant = Date.now(),
): Epreuve[] {
  const inscrit = inscritLe ? Date.parse(inscritLe) : 0;
  const quand = (e: Epreuve) => Date.parse((e.examen ? e.fermeLe : null) ?? e.creeLe);
  return epreuves
    .filter((e) => {
      if (!e.publie || faits.has(e.id) || !peut(e.matiereId, e.offre)) return false;
      if (!e.examen) return Date.parse(e.creeLe) >= inscrit;
      if (!e.ouvreLe || !e.fermeLe || Date.parse(e.fermeLe) > maintenant || Date.parse(e.ouvreLe) < inscrit) return false;
      // Copie remise sur WhatsApp : avant l'envoi des notes, on ne sait pas encore qui a participé.
      return !e.giga || Boolean(e.notesLe);
    })
    .sort((a, b) => Number(b.examen) - Number(a.examen) || quand(b) - quand(a));
}

export const note = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });

export const BAREMES = { quiz: 10, devoir: 20, examen_blanc: 20, grand_examen: 20 } as const;
export const COEFFICIENTS = { quiz: 1, devoir: 2, examen_blanc: 2, grand_examen: 3 } as const;
export type TypeNote = keyof typeof COEFFICIENTS | "examen_non_classe";
export const TYPES_NOTES = Object.keys(COEFFICIENTS) as (keyof typeof COEFFICIENTS)[];
export const LIBELLES_NOTES: Record<TypeNote, string> = {
  quiz: "Quiz", devoir: "Devoirs", examen_blanc: "Examens blancs",
  grand_examen: "Grands examens", examen_non_classe: "Ancien examen non classé",
};

export function typeNote(e: Pick<Essai, "categorie" | "examen">): TypeNote {
  if (e.categorie === "examen_non_classe" || TYPES_NOTES.some((type) => type === e.categorie)) return e.categorie!;
  return e.examen ? "examen_non_classe" : "quiz";
}

/** Une moyenne par type, puis une pondération par type (pas par nombre de tentatives).
 * Les catégories absentes et les anciennes notes sans type identifiable ne sont pas des zéros.
 */
export function bilanPondere(essais: Essai[]) {
  const notes = derniersEssais(essais.filter((e) =>
    Number.isFinite(e.score) && Number.isFinite(e.total) && e.total > 0 && e.score >= 0 && e.score <= e.total));
  const categories = TYPES_NOTES.map((type) => {
    const groupe = notes.filter((e) => typeNote(e) === type);
    const bareme = BAREMES[type];
    const moyenne = groupe.length ? groupe.reduce((s, e) => s + (e.score / e.total) * bareme, 0) / groupe.length : null;
    return { type, coefficient: COEFFICIENTS[type], bareme, moyenne, nombre: groupe.length };
  });
  const prises = categories.filter((c) => c.moyenne !== null);
  const noteGenerale = prises.length ? {
    points: prises.reduce((s, c) => s + (c.moyenne ?? 0) * c.coefficient, 0),
    maximum: prises.reduce((s, c) => s + c.bareme * c.coefficient, 0),
  } : null;
  return { noteGenerale, categories, anciennesNonClassees: notes.filter((e) => typeNote(e) === "examen_non_classe").length };
}
