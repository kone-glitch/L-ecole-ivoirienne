// Heures de publication des leçons. Abidjan est à l'heure UTC toute l'année. Calcul seul.

export const RYTHMES = { jour: "Une leçon par jour", ecole: "Une leçon par jour, du lundi au vendredi", semaine: "Une leçon par semaine" } as const;
export type Rythme = keyof typeof RYTHMES;
export const DELAIS = [1, 2, 3, 6, 12, 24, 48];

const HEURE = 3_600_000;

/** « 2026-12-18T07:00 », saisi à l'heure d'Abidjan. null si la valeur est fausse. */
export function lireDateHeure(valeur: unknown): Date | null {
  if (typeof valeur !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(valeur)) return null;
  const date = new Date(`${valeur}:00Z`);
  // Un 31 février serait reporté au mois suivant : on le refuse.
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 16) !== valeur ? null : date;
}

export function dansHeures(valeur: unknown, maintenant: Date): Date | null {
  const heures = Number(valeur);
  return DELAIS.includes(heures) ? new Date(maintenant.getTime() + heures * HEURE) : null;
}

/** Une date par leçon, dans l'ordre des numéros, à la même heure. */
export function calendrier(numeros: number[], debut: Date, rythme: Rythme): { no: number; le: string }[] {
  let jour = debut.getTime();
  return [...numeros].sort((a, b) => a - b).map((no, i) => {
    if (i) jour += (rythme === "semaine" ? 7 : 1) * 24 * HEURE;
    while (rythme === "ecole" && [0, 6].includes(new Date(jour).getUTCDay())) jour += 24 * HEURE;
    return { no, le: new Date(jour).toISOString() };
  });
}

export const dateHeure = (iso: string) =>
  new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Abidjan" }).format(new Date(iso));
