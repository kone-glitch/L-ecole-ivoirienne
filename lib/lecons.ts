// Classement par matière et par leçon, et groupes de classes. Calcul seul, aucun accès à la base.

const DEJA_NUMEROTE = /^\s*le[çc]on\s*(?:n\s*[°ºo.]\s*)?(\d{1,3})(?!\d)/i;
const PREFIXE_LECON = /^\s*le[çc]on\s*[:–—-]\s*/i;

/** Les anciens documents peuvent porter le numéro dans le titre, sans colonne dédiée. */
export function numeroLecon(numero: number | null | undefined, texte: string | null | undefined): number | null {
  if (typeof numero === "number" && Number.isSafeInteger(numero) && numero >= 1 && numero <= 200) return numero;
  const ancien = texte?.match(DEJA_NUMEROTE)?.[1];
  const valeur = ancien ? Number(ancien) : 0;
  return valeur >= 1 && valeur <= 200 ? valeur : null;
}

/** Un numéro facultatif, limité aux valeurs acceptées par la base. */
export function lireNumeroLecon(valeur: FormDataEntryValue | null): number | null | undefined {
  if (valeur === null || valeur === "") return null;
  if (typeof valeur !== "string" || !/^[1-9]\d{0,2}$/.test(valeur)) return undefined;
  const numero = Number(valeur);
  return numero <= 200 ? numero : undefined;
}

/** « Leçon 1 : Les nombres complexes ». Sans numéro, le titre seul. */
export const titreLecon = (numero: number | null | undefined, titre: string) =>
  numero && !DEJA_NUMEROTE.test(titre) ? `Leçon ${numero} : ${titre.replace(PREFIXE_LECON, "")}` : titre;

/** Leçon d'un quiz, ou null s'il n'en a pas. */
export function nomLecon(numero: number | null | undefined, lecon: string | null | undefined): string | null {
  if (!lecon) return numero ? `Leçon ${numero}` : null;
  return numero || DEJA_NUMEROTE.test(lecon) ? titreLecon(numero, lecon) : PREFIXE_LECON.test(lecon) ? lecon : `Leçon : ${lecon}`;
}

/** Par matière, dans l'ordre alphabétique ; dans chaque matière, par numéro de leçon. Sans numéro : après, dans l'ordre reçu. */
export function parMatiere<T>(
  liste: T[],
  matiere: (x: T) => string | null | undefined,
  numero: (x: T) => number | null | undefined,
  apresNumero?: (a: T, b: T) => number,
): [string, T[]][] {
  const groupes = new Map<string, T[]>();
  for (const x of liste) {
    const nom = matiere(x) || "Autres";
    groupes.set(nom, [...(groupes.get(nom) ?? []), x]);
  }
  return [...groupes]
    .sort(([a], [b]) => Number(a === "Autres") - Number(b === "Autres") || a.localeCompare(b, "fr"))
    .map(([nom, l]) => [nom, l.sort((a, b) => {
      const na = numero(a) ?? Infinity;
      const nb = numero(b) ?? Infinity;
      return na === nb ? (apresNumero?.(a, b) ?? 0) : na - nb;
    })]);
}

export const GROUPES_CLASSES = ["Primaire et collège", "Lycée général", "Lycée technique", "Lycée artistique"] as const;
export function groupeClasse(nom: string): (typeof GROUPES_CLASSES)[number] {
  const serie = /^(?:Seconde|Première|Terminale)\s*(.*)$/.exec(nom)?.[1];
  if (serie === undefined) return "Primaire et collège";
  if (/^H\d/.test(serie)) return "Lycée artistique";
  return /^(?:T\d|AB|B|E|F\d|G\d)\b/.test(serie) ? "Lycée technique" : "Lycée général";
}

const LANGUES = new Set(["Anglais", "Allemand", "Espagnol"]);
/** Langues d'abord, puis les autres matières. Un groupe vide n'est pas rendu. */
export function groupesMatieres<T>(liste: T[], nom: (x: T) => string): [string, T[]][] {
  const langues = liste.filter((x) => LANGUES.has(nom(x)));
  return ([["Langues", langues], ["Autres matières", liste.filter((x) => !langues.includes(x))]] as [string, T[]][]).filter(([, l]) => l.length);
}
