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

export type EquivalencesTokens = { tokens: number; syllabes: number | null; mots: number | null };

export function lireEquivalencesTokens(tokens: unknown, syllabes: unknown, mots: unknown): EquivalencesTokens | null {
  if (typeof tokens !== "string" || !/^\d{1,7}$/.test(tokens.trim())) return null;
  const base = Number(tokens);
  if (base < 1 || base > 1000000) return null;
  function lire(valeur: unknown): number | null {
    if (typeof valeur !== "string") return NaN;
    const texte = valeur.trim().replace(",", ".");
    if (!texte) return null;
    if (!/^\d{1,7}(\.\d{1,4})?$/.test(texte)) return NaN;
    const n = Number(texte);
    return n >= 0.0001 && n <= 1000000 ? n : NaN;
  }
  const y = lire(syllabes);
  const z = lire(mots);
  return Number.isNaN(y) || Number.isNaN(z) ? null : { tokens: base, syllabes: y, mots: z };
}

export function conversionAffichage(ligne?: Record<string, unknown> | null): EquivalencesTokens {
  if (!ligne) return { tokens: 1, syllabes: null, mots: null };
  if (!("conversion_tokens" in ligne))
    return { tokens: 1, syllabes: lireAncienTaux(ligne.syllables_per_token), mots: null };
  return lireEquivalencesTokens(
    String(ligne.conversion_tokens ?? ""),
    String(ligne.conversion_syllables ?? ""),
    String(ligne.conversion_words ?? ""),
  ) ?? { tokens: 1, syllabes: null, mots: null };
}

function lireAncienTaux(valeur: unknown): number | null {
  const taux = lireTauxSyllabes(String(valeur ?? ""));
  return taux.ok ? taux.valeur : null;
}

export function texteEquivalences(tokens: number | null, conversion: EquivalencesTokens): string | null {
  if (tokens === null || !Number.isSafeInteger(tokens) || tokens < 0 || !Number.isSafeInteger(conversion.tokens) || conversion.tokens < 1) return null;
  const nombre = new Intl.NumberFormat("fr-CI");
  const texte = (quantite: number | null, unite: string) => {
    if (quantite === null || !Number.isFinite(quantite) || quantite <= 0) return null;
    const estimation = Math.round(tokens * quantite / conversion.tokens);
    return Number.isSafeInteger(estimation) ? `${nombre.format(estimation)} ${unite}` : null;
  };
  const resultats = [texte(conversion.syllabes, "syllabes"), texte(conversion.mots, "mots")].filter(Boolean);
  return resultats.length ? `≈ ${resultats.join(" ou ")} (estimation)` : null;
}
