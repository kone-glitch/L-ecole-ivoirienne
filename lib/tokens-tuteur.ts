type Mesure = { input_tokens: number | null; output_tokens: number | null };

/** Somme les mesures reçues. Ne présente pas un résultat tronqué comme un total. */
export function totalTokensMesures(lignes: Mesure[] | null, nombreAttendu: number | null): number | null {
  if (lignes === null || nombreAttendu === null || lignes.length !== nombreAttendu) return null;
  let total = 0;
  let mesureConnue = lignes.length === 0;
  for (const ligne of lignes) {
    const entree = ligne.input_tokens ?? 0;
    const sortie = ligne.output_tokens ?? 0;
    if (!Number.isSafeInteger(entree) || !Number.isSafeInteger(sortie) || entree < 0 || sortie < 0) return null;
    if (ligne.input_tokens !== null || ligne.output_tokens !== null) mesureConnue = true;
    total += entree + sortie;
  }
  return mesureConnue && Number.isSafeInteger(total) ? total : null;
}
