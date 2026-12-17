// Emploi du temps officiel d'une classe. Calcul seul, aucun accès à la base ici. Heures d'Abidjan = UTC.

export type Place = { jour: number; heure: string; subject_id: number; matiere: string };
export type DateLecon = { subject_id: number; lecon_no: number; le: string };
export type CoursPrevu = {
  jour: number;
  heure: string;
  date: string;
  /** Deux matières à la même heure : l'élève en suit une seule. */
  matieres: { id: number; nom: string; lecon: number | null }[];
};

const JOUR = 86_400_000;

/** Les sept prochains jours de l'emploi du temps, à partir d'aujourd'hui ou du premier jour de cours. */
export function semaineClasse(places: Place[], dates: DateLecon[], debut: string | null, maintenant: Date): CoursPrevu[] {
  const aujourdhui = maintenant.toISOString().slice(0, 10);
  const depart = Date.parse(`${debut && debut > aujourdhui ? debut : aujourdhui}T00:00:00Z`);
  const prevue = new Map(dates.map((d) => [`${d.subject_id}/${Date.parse(d.le)}`, d.lecon_no]));
  const cours = new Map<string, CoursPrevu>();
  for (const p of places) {
    const heure = p.heure.slice(0, 5);
    const date = [0, 1, 2, 3, 4, 5, 6].map((i) => new Date(depart + i * JOUR)).find((d) => (d.getUTCDay() || 7) === p.jour)!.toISOString().slice(0, 10);
    const cle = `${date}/${heure}`;
    const c = cours.get(cle) ?? { jour: p.jour, heure, date, matieres: [] };
    c.matieres.push({ id: p.subject_id, nom: p.matiere, lecon: prevue.get(`${p.subject_id}/${Date.parse(`${date}T${heure}:00Z`)}`) ?? null });
    cours.set(cle, c);
  }
  return [...cours.values()]
    .map((c) => ({ ...c, matieres: c.matieres.sort((a, b) => a.nom.localeCompare(b.nom, "fr")) }))
    .sort((a, b) => `${a.date}${a.heure}`.localeCompare(`${b.date}${b.heure}`));
}

/** Matières entre lesquelles l'élève doit choisir. `suivies` : celles de son offre ; vide, on montre tout. */
export function choixLangue(places: Place[], suivies: number[]): { id: number; nom: string }[] {
  const permises = suivies.length ? places.filter((p) => suivies.includes(p.subject_id)) : places;
  const choix = permises.filter((p) => permises.some((q) => q.jour === p.jour && q.heure === p.heure && q.subject_id !== p.subject_id));
  return [...new Map(choix.map((p) => [p.subject_id, { id: p.subject_id, nom: p.matiere }])).values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

/** L'élève suit-il bien l'emploi du temps de sa classe, avec toutes les matières de son offre ? */
export function suitSaClasse(places: Place[], creneaux: { jour: number; heure: string; subject_id: number }[], suivies: number[]): boolean {
  const permises = places.filter((p) => suivies.includes(p.subject_id));
  const cle = (c: { jour: number; heure: string }) => `${c.jour}/${c.heure.slice(0, 5)}`;
  const heures = new Set(permises.map(cle));
  return creneaux.length === heures.size
    && creneaux.every((c) => permises.some((p) => cle(p) === cle(c) && p.subject_id === c.subject_id));
}

export type TexteLecon = { title: string; body: string | null; type: string; access_tier: string };
const RANG = ["gratuit", "standard", "premium"];

/** Le cours écrit, prêt à lire : le cours, puis les exercices. null s'il n'y a pas de texte. */
export function texteLecon(numero: number, recus: TexteLecon[]): { titre: string; contenu: string } | null {
  const textes = recus.filter((t) => t.body?.trim())
    .sort((a, b) => RANG.indexOf(a.access_tier) - RANG.indexOf(b.access_tier) || a.title.localeCompare(b.title, "fr"));
  if (!textes.length) return null;
  const titre = textes[0].title.slice(0, 160);
  const parties = textes.map((t) => {
    const nom = t.title.split(" · ").at(-1)!.trim();
    const corps = t.body!.trim().replace(/\r\n/g, "\n");
    // Le texte commence souvent par son propre titre : une seule fois suffit.
    const [premiere, ...reste] = corps.split("\n");
    return `### ${nom}\n${premiere.trim().toLowerCase() === nom.toLowerCase() && reste.length ? reste.join("\n").trim() : corps}`;
  });
  return {
    titre,
    contenu: [`## Leçon ${numero} : ${titre}`, ...parties, "Lis bien cette leçon, puis pose-moi tes questions ici."].join("\n\n"),
  };
}
