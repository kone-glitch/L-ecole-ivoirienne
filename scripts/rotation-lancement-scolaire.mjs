/** Aperçu uniquement : le calendrier ne publie aucun document. UTC = heure d'Abidjan. */
export function planifierLancement({ debut, matieres, jours = [1, 3, 5, 6], heure = "18:00" }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(debut) || !/^(?:(?:0[5-9]|1\d|2[01]):[0-5]\d|22:00)$/.test(heure)
      || !Array.isArray(jours) || jours.length !== 4 || new Set(jours).size !== 4
      || jours.some(jour => !Number.isInteger(jour) || jour < 1 || jour > 7)) throw new TypeError("Créneaux invalides");
  const date = new Date(debut + "T" + heure + ":00Z");
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== debut) throw new TypeError("Date de début invalide");
  const noms = new Set();
  const file = matieres.map(({ matiere, rangs }) => {
    if (typeof matiere !== "string" || !matiere || noms.has(matiere)) throw new TypeError("Matière invalide ou en double");
    noms.add(matiere);
    const parRang = new Map();
    for (const c of rangs) {
      if (!Number.isInteger(c.rang) || c.rang < 1 || c.rang > 4 || parRang.has(c.rang)) throw new TypeError("Rang invalide ou en double");
      parRang.set(c.rang, c);
    }
    const attendues = [];
    for (let rang = 1; rang <= 4; rang++) {
      const c = parRang.get(rang);
      if (!c?.ordreValide || !c?.coursRedige || !Number.isInteger(c.numeroInterne) || c.numeroInterne < 1 || c.numeroInterne > 200) break;
      attendues.push({rang, numeroInterne: c.numeroInterne, quiz: c.quizPret === true});
    }
    return {matiere, attendues};
  }).filter(x => x.attendues.length);
  const seances = [];
  while (file.length) {
    if (jours.includes(date.getUTCDay() || 7)) {
      const m = file.shift();
      seances.push({le: date.toISOString(), matiere: m.matiere, ...m.attendues.shift()});
      if (m.attendues.length) file.push(m);
    }
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return seances;
}
