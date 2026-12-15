// Bilan des quiz d'un élève. Calcul seul, aucun accès à la base ici.

export type Essai = {
  id: string;
  quizId: string | null;
  titre: string;
  matiere: string;
  score: number;
  total: number;
  date: string;
};

export type LigneNotion = { notion: string | null; choisi: number | null; correct: number };
export type NotionARevoir = { notion: string; matiere: string; erreurs: number };
export type BilanMatiere = { matiere: string; quiz: number; moyenne: number };

const cle = (e: Essai) => e.quizId ?? `titre:${e.matiere}:${e.titre}`;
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
      .map(([matiere, liste]) => ({ matiere, quiz: liste.length, moyenne: moyenne(liste) }))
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
export function notionsFragiles(corrections: { matiere: string; detail: LigneNotion[] }[]): NotionARevoir[] {
  const notions = new Map<string, NotionARevoir>();
  for (const { matiere, detail } of corrections)
    for (const l of detail) {
      if (!l.notion || l.choisi === l.correct) continue;
      const id = `${matiere}|${l.notion.toLocaleLowerCase("fr")}`;
      const n = notions.get(id) ?? { notion: l.notion, matiere, erreurs: 0 };
      n.erreurs++;
      notions.set(id, n);
    }
  return [...notions.values()].sort((a, b) => b.erreurs - a.erreurs || a.notion.localeCompare(b.notion, "fr"));
}

export const note = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
