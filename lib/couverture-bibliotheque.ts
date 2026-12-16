type Lien = { level_id: number; subject_id: number };
type Contenu = { level_id: number; subject_id: number | null; published: boolean };

/** Une matière sans configuration de classe reste disponible, comme dans matiereDeLaClasse. */
export function couvertureBibliotheque(liens: Lien[], contenus: Contenu[]) {
  const classesConfigurees = new Set(liens.map((l) => l.level_id));
  const cle = (niveau: number, matiere: number) => `${niveau}:${matiere}`;
  const programmees = new Set(liens.map((l) => cle(l.level_id, l.subject_id)));
  const nombres = new Map<string, number>();
  for (const c of contenus) {
    if (!c.published || c.subject_id === null) continue;
    const k = cle(c.level_id, c.subject_id);
    nombres.set(k, (nombres.get(k) ?? 0) + 1);
  }
  return {
    applicable: (niveau: number, matiere: number) => !classesConfigurees.has(niveau) || programmees.has(cle(niveau, matiere)),
    compter: (niveau: number, matiere: number) => nombres.get(cle(niveau, matiere)) ?? 0,
  };
}
