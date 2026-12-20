/**
 * Progression de référence affichée pour la Terminale D.
 *
 * Ce registre ne crée ni leçons ni ressources en base : les droits et la
 * validation restent ceux de `chapters`. Il sert uniquement à rendre l'ordre
 * identique dans la bibliothèque et les quiz, y compris quand Supabase
 * renvoie les matières dans un ordre alphabétique.
 */

export const TERMINALE_D_PROGRAMME = {
  "Mathématiques": [
    "Limites et continuité",
    "Probabilité conditionnelle et variable aléatoire",
    "Dérivabilité et étude de fonctions",
    "Primitives",
    "Fonctions logarithmes",
    "Nombres complexes",
    "Fonctions exponentielles et fonctions puissances",
    "Nombres complexes et géométrie du plan",
    "Suites numériques",
    "Calcul intégral",
    "Statistique à deux variables",
    "Équations différentielles",
  ],
  "Physique-Chimie": [
    "Mécanique : cinématique, dynamique, énergie, oscillations, gravitation",
    "Électricité : condensateur, dipôle RC, RL, RLC, courant alternatif",
    "Électromagnétisme",
    "Physique nucléaire : radioactivité, fission, fusion",
    "Chimie générale : pH, acide-base, dosages, cinétique chimique",
    "Chimie organique : alcanes, alcènes, alcools, acides carboxyliques, esters, amines",
  ],
  SVT: [
    "La méiose et la formation des gamètes",
    "Le brassage génétique et les lois de Mendel",
    "Les mutations et la génétique des populations",
    "La génétique humaine",
    "La reproduction sexuée chez l'homme",
    "La reproduction sexuée chez la femme",
    "La régulation hormonale de la reproduction",
    "La fécondation et la gestation",
    "Le système immunitaire - immunité innée",
    "L'immunité adaptative",
    "Les dysfonctionnements du système immunitaire (SIDA, allergies)",
    "La communication chimique et nerveuse",
    "Le fonctionnement du muscle",
    "Le maintien de la constance du milieu intérieur",
    "La mise en place des gisements miniers en Côte d'Ivoire",
    "L'exploitation des gisements miniers en Côte d'Ivoire",
    "L'amélioration et la protection des sols",
    "La tectonique des plaques / Géologie générale",
    "Les écosystèmes et l'environnement",
    "La photosynthèse et la production végétale",
    "L'alimentation et la santé",
  ],
  Français: [
    "Méthodologie : commentaire composé",
    "Méthodologie : dissertation",
    "Méthodologie : résumé de texte",
    "Étude d'œuvres intégrales et perfectionnement linguistique",
    "Textes argumentatifs",
  ],
  Philosophie: [
    "Méthodologie : dissertation et commentaire de texte philosophique",
    "L'homme et la connaissance : conscience, inconscient, langage, vérité",
    "La société : État, justice, liberté, religion",
    "La science et la vérité : raison, expérience, progrès technique",
  ],
  Histoire: [
    "L'ONU",
    "De la bipolarisation à un monde unipolaire / Guerre froide",
    "La montée des nationalismes / Décolonisation de l'Afrique",
    "La Côte d'Ivoire de la colonie à la nation",
    "La Côte d'Ivoire depuis 1960",
    "L'intégration africaine / CEDEAO / UA",
  ],
  Géographie: [
    "Les fondements du développement économique de la Côte d'Ivoire",
    "Les secteurs d'activité économique de la Côte d'Ivoire",
    "Les problèmes de développement économique de la Côte d'Ivoire",
    "Le Brésil : un géant de l'Amérique latine",
    "La Corée du Sud : pays émergent",
    "La mondialisation / Coopération internationale",
    "Les relations UE / ACP : coopération Nord-Sud",
  ],
  Anglais: [
    "Lifestyle and Moving with the Times",
    "Freedom and Rights",
    "Development Issues",
    "What the Future Holds",
    "Managing Resources",
    "Contemporary Africa",
    "Grammar: Tenses, Passive Voice, Reported Speech, Modals, Conditionals, Essay Writing",
  ],
} as const;

const ORDRE_MATIERES = [
  "Mathématiques",
  "Physique-Chimie",
  "SVT",
  "Français",
  "Philosophie",
  "Histoire",
  "Géographie",
  "Histoire-Géographie",
  "Anglais",
] as const;

function sansAccents(texte: string): string {
  return texte
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr")
    .replace(/[‐‑‒–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export function estTerminaleD(nomClasse: string | null | undefined): boolean {
  return /^terminale\s+d$/i.test(nomClasse?.trim() ?? "");
}

/** Histoire-Géographie reste un groupe unique si la base le fournit ainsi. */
export function ordreMatiereTerminaleD(nom: string | null | undefined): number {
  const cle = sansAccents(nom ?? "");
  const index = ORDRE_MATIERES.findIndex((matiere) => sansAccents(matiere) === cle);
  if (index >= 0) return index;
  if (cle === "physique") return 1.1;
  if (cle === "chimie") return 1.2;
  if (cle === "hg" || cle === "histoire geo" || cle === "histoire-geographie") return 7;
  return Number.MAX_SAFE_INTEGER;
}

export function trierGroupesTerminaleD<T>(groupes: [string, T[]][]): [string, T[]][] {
  return groupes
    .map((groupe, index) => ({ groupe, index }))
    .sort((a, b) => ordreMatiereTerminaleD(a.groupe[0]) - ordreMatiereTerminaleD(b.groupe[0]) || a.index - b.index)
    .map(({ groupe }) => groupe);
}

/** Le nom peut être celui de la matière unifiée (« Histoire-Géographie »). */
export function progressionTerminaleD(nom: string | null | undefined): readonly string[] | null {
  const cle = sansAccents(nom ?? "");
  if (cle === "hg" || cle === "histoire geo" || cle === "histoire-geographie") {
    return [...TERMINALE_D_PROGRAMME.Histoire, ...TERMINALE_D_PROGRAMME.Géographie];
  }
  const entree = Object.entries(TERMINALE_D_PROGRAMME).find(([matiere]) => sansAccents(matiere) === cle);
  return entree?.[1] ?? null;
}


