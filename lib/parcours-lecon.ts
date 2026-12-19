// Calculs partagés par les séances et le carnet. Aucun droit n'est accordé côté navigateur.
export const DELAI_SEANCE_MS = 20 * 60 * 1000;
export const DELAI_DEVOIR_MS = 48 * 60 * 60 * 1000;
export const DUREE_QUIZ_MS = 10 * 60 * 1000;
const n = (x: string | null | undefined) => x ? Date.parse(x) : NaN;

export function progressionLecon(maintenant: number, ouvertures: readonly (string | null)[], termine: string | null) {
  const seances = [0, 1, 2].map(i => {
    const commencee = Number.isFinite(n(ouvertures[i]));
    const a = n(ouvertures[i - 1]);
    const ouverture = i > 0 && Number.isFinite(a) ? a + DELAI_SEANCE_MS : null;
    return { numero: i + 1, commencee, ouverture, accessible: i === 0 || ouverture !== null && maintenant >= ouverture };
  });
  return { seances, quizAccessible: seances[2].commencee && Number.isFinite(n(termine)) && n(termine) >= n(ouvertures[2]) };
}
export function ouvertureDevoir(instantPublication: string | null, offre: string, maintenant: number) {
  const ts = n(instantPublication);
  const ouverture = Number.isFinite(ts) ? ts + DELAI_DEVOIR_MS : null;
  return { ouverture, accessible: offre === "premium" && ouverture !== null && maintenant >= ouverture };
}

export const COEFF_EVALUATION = { quiz: 1, devoir: 2, examen_blanc: 2, grand_examen: 3 } as const;
export type NoteEvaluation = { id: string; type: keyof typeof COEFF_EVALUATION; points: number; maximum: number };
export function moyenneEvaluations(notes: readonly NoteEvaluation[]): number | null {
  const vues = new Set<string>();
  let points = 0, coefficients = 0;
  for (const note of notes) {
    const coef = COEFF_EVALUATION[note.type];
    if (!coef || vues.has(note.id) || !Number.isFinite(note.points) || !Number.isFinite(note.maximum)
      || note.maximum <= 0 || note.points < 0 || note.points > note.maximum) continue;
    vues.add(note.id);
    points += 20 * note.points / note.maximum * coef;
    coefficients += coef;
  }
  return coefficients ? Math.round(100 * points / coefficients) / 100 : null;
}
