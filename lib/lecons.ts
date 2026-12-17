import { comparerLecons, numeroInterneLecon, numerosAffiches, type PositionsLecons } from "./ordre-lecons.ts";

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

export function sansNumeroLecon(titre: string): string {
  return titre.replace(DEJA_NUMEROTE, "").replace(/^\s*[:–—.\-]\s*/, "").replace(PREFIXE_LECON, "").trim();
}

/** Le titre d’origine n’est jamais modifié : seul son préfixe à l’écran change. */
export function nomLeconClassee(positions: PositionsLecons, no: number | null | undefined, titre: string | null | undefined): string | null {
  if (!Object.keys(positions).length) return nomLecon(no, titre);
  const nettoye = titre ? sansNumeroLecon(titre) : null;
  const affiche = no == null ? undefined : numerosAffiches(positions)[no];
  return affiche ? (nettoye ? `Leçon ${affiche} : ${nettoye}` : `Leçon ${affiche}`) : nettoye || null;
}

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

export type ProgrammeLecon = { numero: number; titre: string };

/**
 * Les ressources issues des fiches LEI portent un identifiant stable qui
 * contient le vrai numéro de la leçon. Il est prioritaire sur un ancien
 * `lecon_no` éventuellement mal renseigné (par exemple un sujet BAC placé en
 * leçon 17).
 */
const CLE_LEI_NUMERO = /^lei-.+-(\d+)-(?:gratuit|standard|premium)$/i;
export function numeroLeconCanonique(
  numero: number | null | undefined,
  titre: string | null | undefined,
  cleLecon: string | null | undefined,
  programme: ProgrammeLecon[] = [],
): number | null {
  const depuisCle = cleLecon?.match(CLE_LEI_NUMERO)?.[1];
  const candidat = depuisCle ? Number(depuisCle) : numeroLecon(numero, titre);
  if (!candidat) return null;
  // Quand le registre du programme est disponible, aucune autre valeur ne
  // peut être affichée comme une leçon.
  return programme.length && !programme.some((p) => p.numero === candidat) ? null : candidat;
}

const SUJET_TYPE_BAC = /(?:sujet|évaluation|evaluation)\s+type\s+(?:bac|bepc)|type\s+(?:bac|bepc)/i;
const SUJET_BAC_GENERAL = /(?:sujet|annale|devoir\s+blanc|examen\s+blanc|épreuve|epreuve|bac\s+général|bac\s+general|giga\s+examen)/i;

/** Un exercice d'évaluation attaché à une leçon, et non un cours. */
export function estSujetTypeBac(type: string, titre: string): boolean {
  return type === "exercice" && SUJET_TYPE_BAC.test(titre);
}

/** Un sujet qui couvre plusieurs leçons et ne doit pas recevoir de numéro. */
export function estSujetBacGeneral(type: string, titre: string): boolean {
  return type !== "cours" && SUJET_BAC_GENERAL.test(titre) && !estSujetTypeBac(type, titre);
}

export type ClassementRessources<T> = {
  lecons: { numero: number; titre: string | null; ressources: T[] }[];
  sujetsTypeBac: { numero: number; titre: string | null; ressources: T[] }[];
  bacGeneral: T[];
  complements: T[];
};

/**
 * Classe les ressources sans inventer de leçon : les numéros qui ne sont pas
 * dans le programme (ou qui identifient un sujet transversal) sortent des
 * groupes de leçons.
 */
export function classerRessources<T>(
  liste: T[],
  options: {
    programme?: ProgrammeLecon[];
    positions?: PositionsLecons;
    numero: (x: T) => number | null | undefined;
    titre: (x: T) => string;
    type: (x: T) => string;
    cleLecon?: (x: T) => string | null | undefined;
  },
): ClassementRessources<T> {
  const positions = options.positions ?? {};
  const classementSaisi = Object.keys(positions).length > 0;
  const programme = classementSaisi ? [] : options.programme ?? [];
  const groupes = new Map<number, { titre: string | null; ressources: T[] }>();
  const sujets = new Map<number, { titre: string | null; ressources: T[] }>();
  const bacGeneral: T[] = [];
  const complements: T[] = [];

  for (const x of liste) {
    const titre = options.titre(x);
    const type = options.type(x);
    const numero = classementSaisi ? numeroInterneLecon(options.numero(x))
      : numeroLeconCanonique(options.numero(x), titre, options.cleLecon?.(x), programme);
    const programmeLecon = numero ? programme.find((p) => p.numero === numero) : null;
    const rattache = numero !== null && (
      programme.length > 0 ||
      Boolean(options.cleLecon?.(x)) ||
      type === "cours" ||
      DEJA_NUMEROTE.test(titre)
    );

    if (estSujetTypeBac(type, titre) && rattache && numero !== null) {
      const groupe = sujets.get(numero) ?? { titre: programmeLecon?.titre ?? null, ressources: [] };
      groupe.ressources.push(x);
      if (!groupe.titre && type === "exercice") groupe.titre = titre.replace(/\s*[·:-]\s*(?:évaluation|evaluation)\s+type\s+(?:bac|bepc).*$/i, "").trim();
      sujets.set(numero, groupe);
    } else if (rattache && numero !== null && !estSujetBacGeneral(type, titre)) {
      const groupe = groupes.get(numero) ?? { titre: programmeLecon?.titre ?? null, ressources: [] };
      groupe.ressources.push(x);
      if (!groupe.titre && type === "cours") groupe.titre = titre;
      groupes.set(numero, groupe);
    } else if (estSujetBacGeneral(type, titre)) {
      bacGeneral.push(x);
    } else {
      complements.push(x);
    }
  }

  const versListe = (m: Map<number, { titre: string | null; ressources: T[] }>) => [...m]
    .sort(([a], [b]) => comparerLecons(positions, a, b))
    .map(([numero, groupe]) => ({ numero, ...groupe }));
  return { lecons: versListe(groupes), sujetsTypeBac: versListe(sujets), bacGeneral, complements };
}
