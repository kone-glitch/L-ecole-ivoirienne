// Emploi du temps de l'élève. Calcul seul, aucun accès à la base ici. Heures d'Abidjan = UTC.

export type MatiereSuivie = { subject_id: number; coefficient: number };
export type Creneau = { jour: number; heure: string; matiere: number };
export type Seance = {
  id: string;
  jour: string;
  heure: string;
  subject_id: number;
  matiere: string;
  titre: string | null;
  etat: "a_faire" | "commencee" | "faite";
  commence_le: string | null;
  conversation_id: string | null;
};
export type EtatCours = "verrouille" | "a_commencer" | "en_retard" | "commence" | "fait" | "manque";

export const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
export const DUREE = 45;
const PAUSE = 10;
/** Départ entre ces heures : même avec 4 cours, la soirée finit au plus tard à 23 h 30. */
export const HEURE_MIN = "05:00";
export const HEURE_MAX = "20:00";
/** Minutes de retard sans conséquence. */
const TOLERANCE = 15;

const minutes = (heure: string) => Number(heure.slice(0, 2)) * 60 + Number(heure.slice(3, 5));
const enHeure = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export const finDuCours = (heure: string) => enHeure(minutes(heure) + DUREE);
export const heureLisible = (heure: string) =>
  `${Number(heure.slice(0, 2))} h${heure.slice(3, 5) === "00" ? "" : ` ${heure.slice(3, 5)}`}`;
export const heureValide = (heure: string) =>
  /^([01]\d|2[0-3]):[0-5]\d$/.test(heure) && heure >= HEURE_MIN && heure <= HEURE_MAX;

/** Au moins 2 jours, et 3 cours par jour au plus. */
export const joursMinimum = (nombreDeMatieres: number) => Math.min(7, Math.max(2, Math.ceil(nombreDeMatieres / 3)));

/**
 * Emploi du temps de la semaine, sans IA : mêmes entrées, même résultat.
 * Deux cours par jour en général ; trois, ou quatre si c'est inévitable, quand il y a beaucoup de matières.
 * null : heure ou jours impossibles.
 */
export function composer(matieres: MatiereSuivie[], jours: number[], heure: string): Creneau[] | null {
  const semaine = [...new Set(jours)].filter((j) => Number.isInteger(j) && j >= 1 && j <= 7).sort((a, b) => a - b);
  const liste = [
    ...new Map(matieres.map((m) => [m.subject_id, { id: m.subject_id, coef: Number(m.coefficient) || 1, cours: 1 }])).values(),
  ].sort((a, b) => b.coef - a.coef || a.id - b.id);
  const n = liste.length;
  const d = semaine.length;
  if (!n || !d || n > 4 * d || !heureValide(heure)) return null;

  // Chaque matière une fois, puis les places restantes selon le coefficient.
  const total = Math.min(n * d, Math.max(n, 2 * d));
  for (let reste = total - n; reste > 0; reste--)
    liste.filter((m) => m.cours < d).reduce((a, b) => (b.coef / b.cours > a.coef / a.cours ? b : a)).cours++;

  // Le même nombre de cours chaque jour, à un près.
  const places = new Map(semaine.map((j) => [j, Math.floor(total / d)]));
  const plus = total % d;
  for (let i = 0; i < plus; i++) {
    const j = semaine[Math.floor((i * d) / plus)];
    places.set(j, places.get(j)! + 1);
  }

  // Les matières les plus fréquentes d'abord, sur les jours les plus libres, loin de leurs autres cours.
  const parJour = new Map<number, typeof liste>(semaine.map((j) => [j, []]));
  for (const m of [...liste].sort((a, b) => b.cours - a.cours)) {
    const pris: number[] = [];
    const ecart = (j: number) => Math.min(7, ...pris.map((p) => Math.min(Math.abs(p - j), 7 - Math.abs(p - j))));
    for (let i = 0; i < m.cours; i++) {
      const j = semaine
        .filter((x) => !pris.includes(x))
        .reduce((a, b) => ((places.get(b)! - places.get(a)! || ecart(b) - ecart(a)) > 0 ? b : a));
      pris.push(j);
      places.set(j, places.get(j)! - 1);
      parJour.get(j)!.push(m);
    }
  }
  return semaine.flatMap((jour) =>
    parJour
      .get(jour)!
      .sort((a, b) => b.coef - a.coef || a.id - b.id)
      .map((m, i) => ({ jour, heure: enHeure(minutes(heure) + i * (DUREE + PAUSE)), matiere: m.id })),
  );
}

export const debutDuCours = (s: Pick<Seance, "jour" | "heure">) => Date.parse(`${s.jour}T${s.heure.slice(0, 5)}:00Z`);
export const dateDuJour = (maintenant: Date) => maintenant.toISOString().slice(0, 10);
export const ilYA = (jours: number, maintenant: Date) => dateDuJour(new Date(maintenant.getTime() - jours * 86_400_000));

export function etatCours(s: Seance, maintenant: Date): EtatCours {
  if (s.etat === "faite") return "fait";
  if (s.etat === "commencee") return "commence";
  if (s.jour < dateDuJour(maintenant)) return "manque";
  const passe = maintenant.getTime() - debutDuCours(s);
  return passe < 0 ? "verrouille" : passe > TOLERANCE * 60_000 ? "en_retard" : "a_commencer";
}

/** Vrai si le cours a commencé plus d'un quart d'heure après l'heure prévue. */
export const commenceEnRetard = (s: Seance) =>
  s.commence_le !== null && Date.parse(s.commence_le) - debutDuCours(s) > TOLERANCE * 60_000;

/** Cours manqués des 7 derniers jours dont la matière n'a pas été reprise depuis. */
export function aReprendre(seances: Seance[], maintenant: Date): Seance[] {
  const limite = ilYA(7, maintenant);
  return seances.filter(
    (s) =>
      etatCours(s, maintenant) === "manque" &&
      s.jour >= limite &&
      !seances.some((r) => r.subject_id === s.subject_id && r.etat !== "a_faire" && debutDuCours(r) > debutDuCours(s)),
  );
}

/** Premier cours de la grille à partir de demain. */
export function prochainCreneau<T extends { jour: number; heure: string }>(creneaux: T[], maintenant: Date): T | null {
  const jour = maintenant.getUTCDay() || 7;
  const dans = (c: T) => ((c.jour - jour + 6) % 7) * 1440 + minutes(c.heure);
  return creneaux.length ? creneaux.reduce((a, b) => (dans(b) < dans(a) ? b : a)) : null;
}

/** Même règle que emploi_enregistrer, qui décide toujours. null : changement permis dès maintenant. */
export function prochainChangement(modifieLe: string, maintenant: Date): Date | null {
  const date = new Date(Date.parse(modifieLe) + 7 * 86_400_000);
  return date > maintenant ? date : null;
}
