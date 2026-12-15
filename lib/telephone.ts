/**
 * Numéros ivoiriens : 10 chiffres depuis 2021 (ex. 07 00 00 00 00), quel que soit
 * le réseau (Orange, MTN, Moov). On accepte aussi +225 / 00225 / 225 devant.
 */
export function normaliserTelephone(saisie: string): string | null {
  let chiffres = saisie.replace(/[^\d+]/g, "");
  if (chiffres.startsWith("+")) chiffres = chiffres.slice(1);
  else if (chiffres.startsWith("00")) chiffres = chiffres.slice(2);
  chiffres = chiffres.replace(/\D/g, "");
  if (chiffres.length === 13 && chiffres.startsWith("225")) chiffres = chiffres.slice(3);
  return /^\d{10}$/.test(chiffres) ? chiffres : null;
}

/** La saisie ressemble-t-elle à un numéro plutôt qu'à un identifiant ou un email ? */
export function ressembleATelephone(saisie: string): boolean {
  return /^[\d\s+().-]+$/.test(saisie.trim()) && saisie.replace(/\D/g, "").length >= 8;
}

/** Formes sous lesquelles un même numéro a pu être enregistré. */
export function variantesTelephone(national: string): string[] {
  const paires = national.match(/.{2}/g)?.join(" ") ?? national;
  return [
    national,
    paires,
    `+225${national}`,
    `225${national}`,
    `+225 ${paires}`,
    `00225${national}`,
  ];
}
