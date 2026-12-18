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

export type TauxSyllabes = { ok: true; valeur: number | null } | { ok: false };

/** Taux d'affichage exclusivement. Une case vide désactive l'estimation. */
export function lireTauxSyllabes(saisie: unknown): TauxSyllabes {
  if (typeof saisie !== "string") return { ok: false };
  const texte = saisie.trim().replace(",", ".");
  if (!texte) return { ok: true, valeur: null };
  if (!/^\d{1,3}(\.\d{1,4})?$/.test(texte)) return { ok: false };
  const valeur = Number(texte);
  return valeur >= 0.0001 && valeur <= 100 ? { ok: true, valeur } : { ok: false };
}

export function estimerSyllabes(tokens: number | null, taux: number | null): number | null {
  if (tokens === null || taux === null || !Number.isSafeInteger(tokens) || tokens < 0 ||
      !Number.isFinite(taux) || taux < 0.0001 || taux > 100) return null;
  const estimation = Math.round(tokens * taux);
  return Number.isSafeInteger(estimation) ? estimation : null;
}
