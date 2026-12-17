export type PositionsLecons = Record<number, number>;
export type PositionsMatieres = Record<number, PositionsLecons>;

export function numeroInterneLecon(numero: number | null | undefined): number | null {
  return typeof numero === "number" && Number.isInteger(numero) && numero >= 1 && numero <= 200
    ? numero : null;
}

/** Leçons non classées à la suite, sans les masquer ni changer le numéro de rattachement. */
export function rangLecon(positions: PositionsLecons, numero: number): number {
  return positions[numero] ?? (Object.keys(positions).length ? 200 + numero : numero);
}

export function comparerLecons(positions: PositionsLecons, a: number, b: number): number {
  return rangLecon(positions, a) - rangLecon(positions, b) || a - b;
}

/** Numéros continus pour l’écran, indépendants des rangs et des identifiants. */
export function numerosAffiches(positions: PositionsLecons): PositionsLecons {
  return Object.fromEntries(
    Object.keys(positions).map(Number)
      .sort((a, b) => comparerLecons(positions, a, b))
      .map((no, index) => [no, index + 1]),
  );
}

export function lirePositions(form: FormData): { lecon_no: number; position: number }[] | null {
  const lignes: { lecon_no: number; position: number }[] = [];
  const numeros = new Set<number>();
  const positions = new Set<number>();
  for (const [nom, valeur] of form) {
    if (!nom.startsWith("rang-")) continue;
    if (valeur === "") continue;
    if (!/^rang-[1-9]\d{0,2}$/.test(nom) || typeof valeur !== "string" || !/^[1-9]\d{0,2}$/.test(valeur)) return null;
    const lecon_no = numeroInterneLecon(Number(nom.slice(5)));
    const position = numeroInterneLecon(Number(valeur));
    if (lecon_no === null || position === null || numeros.has(lecon_no) || positions.has(position)) return null;
    numeros.add(lecon_no);
    positions.add(position);
    lignes.push({ lecon_no, position });
  }
  return lignes.length ? lignes : null;
}
