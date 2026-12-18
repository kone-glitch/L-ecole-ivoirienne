import { normaliser } from "./perimetre.ts";

export type ReferenceScolaire = { titre: string; extrait: string; origine?: "bibliothèque" | "fiche validée" };
export type ExtraitIndex = { id: string; title: string; kind: string; extrait: string };
export type AutorisationIndex = { id: string; chapter: string | null };

const ALIAS_DE_RUBRIQUE: Record<string, string[]> = {
  "proprietes de thales dans un triangle": ["thales"],
  "triangle rectangle": ["pythagore"],
  "applications affines": ["fonction affine", "fonctions affines"],
};

function extraitDansUneFiche(extrait: string, cle: string): string {
  // Une fiche générale peut couvrir plusieurs notions. Pour une rubrique
  // identifiée, ne garder que son court passage, jamais la fiche entière.
  const ancres = [cle.trim(), ...(ALIAS_DE_RUBRIQUE[cle.trim()] ?? [])];
  const lignes = extrait.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const rang = lignes.findIndex(l => ancres.includes(normaliser(l).trim()));
  if (rang < 0 || rang + 1 >= lignes.length) return "";
  const suivante = lignes[rang + 1];
  if (Object.values(ALIAS_DE_RUBRIQUE).flat().includes(normaliser(suivante).trim())) return "";
  const suite = lignes[rang + 2];
  // Une relation mathématique suivie d'une phrase explicative peut tenir
  // sur deux lignes. Un autre titre (ligne courte, sans ponctuation) arrête l’extrait.
  const ajouterSuite = suite && suivante.length <= 70 && /[=√²³]/.test(suivante) &&
     suite.length >= 55 && !Object.values(ALIAS_DE_RUBRIQUE).flat().includes(normaliser(suite).trim());
  return [lignes[rang], suivante, ...(ajouterSuite ? [suite] : [])].join("\n");
}

const TYPES_PEDAGOGIQUES = new Set(["cours", "formule", "methode", "erreurs"]);

// Les seuls IDs admis proviennent de la RPC liée au compte et de l’index actif,
// validé administrativement. Le titre ou le chapitre doit porter la notion contrôlée.
export function referencesDeNotion(
  titreNotion: string, candidats: ExtraitIndex[], controles: AutorisationIndex[],
): ReferenceScolaire[] {
  const cle = normaliser(titreNotion);
  if (cle.trim().length < 4) return [];
  const permis = new Map(controles.map(r => [r.id, r.chapter]));
  const vus = new Set<string>();
  const resultat: ReferenceScolaire[] = [];
  for (const r of candidats) {
    if (!permis.has(r.id) || !TYPES_PEDAGOGIQUES.has(r.kind)) continue;
    const chapitre = permis.get(r.id);
    const titreLie = normaliser(r.title).includes(cle) || Boolean(chapitre && normaliser(chapitre).includes(cle));
    const texte = titreLie ? r.extrait : r.kind === "cours" ? extraitDansUneFiche(r.extrait, cle) : "";
    const extrait = texte.trim().slice(0, 1000);
    if (!extrait || vus.has(extrait)) continue;
    vus.add(extrait);
    resultat.push({ titre: r.title.slice(0, 160), extrait });
    if (resultat.length === 2) break;
  }
  return resultat;
}

// Retient un extrait de chaque canal quand ils existent, sans répéter
// deux fois un même passage importé de Clair et publié dans la bibliothèque.
export function rapprocherReferences(
  fiches: ReferenceScolaire[], bibliotheque: ReferenceScolaire[],
): ReferenceScolaire[] {
  const uniques = new Map<string, ReferenceScolaire>();
  for (const r of [
    ...bibliotheque.slice(0, 1).map(x => ({...x, origine: "bibliothèque" as const})),
    ...fiches.map(x => ({...x, origine: "fiche validée" as const})),
    ...bibliotheque.slice(1).map(x => ({...x, origine: "bibliothèque" as const})),
  ]) {
    const cle = normaliser(r.extrait);
    if (!uniques.has(cle)) uniques.set(cle, r);
  }
  return [...uniques.values()].slice(0, 2);
}
