// Textes publics qui annoncent une bibliothèque. Tant qu'aucun document n'est publié, le texte
// d'origine est remplacé par ce qui existe vraiment. Un texte écrit par l'administrateur est gardé.
export const TEXTES_SANS_BIBLIOTHEQUE = {
  reassurance: "Des explications et des exercices avec le tuteur, pour avancer à ton rythme.",
  coursesTitle: "Une bibliothèque en préparation",
  coursesText: "Les cours et annales arriveront par classe et par matière. Ils ne sont pas encore disponibles.",
  closingText: "Crée un compte élève pour poser tes questions au tuteur de ta classe.",
} as const;

export function textesHonnetes<T extends Record<keyof typeof TEXTES_SANS_BIBLIOTHEQUE, string>>(
  textes: T,
  origine: Record<keyof typeof TEXTES_SANS_BIBLIOTHEQUE, string>,
  bibliotheque: boolean,
): T {
  if (bibliotheque) return textes;
  const resultat = { ...textes };
  for (const cle of Object.keys(TEXTES_SANS_BIBLIOTHEQUE) as (keyof typeof TEXTES_SANS_BIBLIOTHEQUE)[]) {
    if (textes[cle] === origine[cle]) resultat[cle] = TEXTES_SANS_BIBLIOTHEQUE[cle] as T[typeof cle];
  }
  return resultat;
}
