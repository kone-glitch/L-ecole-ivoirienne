import { normaliser } from "./perimetre.ts";

export type ReferenceScolaire = { titre: string; extrait: string };
export type ExtraitIndex = { id: string; title: string; kind: string; extrait: string };
export type AutorisationIndex = { id: string; chapter: string | null };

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
    if (!normaliser(r.title).includes(cle) && !(chapitre && normaliser(chapitre).includes(cle))) continue;
    const extrait = r.extrait.trim().slice(0, 1000);
    if (!extrait || vus.has(extrait)) continue;
    vus.add(extrait);
    resultat.push({ titre: r.title.slice(0, 160), extrait });
    if (resultat.length === 2) break;
  }
  return resultat;
}
