import type { PositionsLecons } from "./ordre-lecons.ts";

export type BlocPC = "physique" | "chimie";
export const NOM_BLOC_PC: Record<BlocPC, string> = { physique: "Physique", chimie: "Chimie" };

// Identifiants du référentiel existant. Ce découpage de présentation ne modifie
// aucune référence de cours, aucun ordre stocké ni aucune règle d'accès.
const CLASSE_TERMINALE_D = 10;
const MATIERE_PC = 4;
const RANG_PREMIER_CHAPITRE_CHIMIE = 16;

export function estPhysiqueChimieTerminaleD(classe?: number | null, matiere?: number | null): boolean {
  return classe === CLASSE_TERMINALE_D && matiere === MATIERE_PC;
}

export function blocLeconPC(
  classe: number | null | undefined,
  matiere: number | null | undefined,
  positions: PositionsLecons,
  numero: number | null | undefined,
): BlocPC | null {
  if (!estPhysiqueChimieTerminaleD(classe, matiere) || numero == null) return null;
  const rang = positions[numero];
  if (!Number.isInteger(rang) || rang < 1) return null;
  return rang < RANG_PREMIER_CHAPITRE_CHIMIE ? "physique" : "chimie";
}

export function positionsDuBlocPC(
  classe: number | null | undefined,
  matiere: number | null | undefined,
  positions: PositionsLecons,
  bloc: BlocPC | null,
): PositionsLecons {
  if (!bloc || !estPhysiqueChimieTerminaleD(classe, matiere)) return positions;
  return Object.fromEntries(
    Object.entries(positions).filter(([no]) => blocLeconPC(classe, matiere, positions, Number(no)) === bloc),
  );
}

export function positionsAfficheesPC(
  classe: number | null | undefined,
  matiere: number | null | undefined,
  positions: PositionsLecons,
  numero: number | null | undefined,
): PositionsLecons {
  return positionsDuBlocPC(classe, matiere, positions, blocLeconPC(classe, matiere, positions, numero));
}

export function nomMatierePC(
  nom: string,
  classe: number | null | undefined,
  matiere: number | null | undefined,
  positions: PositionsLecons,
  numero: number | null | undefined,
): string {
  const bloc = blocLeconPC(classe, matiere, positions, numero);
  return bloc ? NOM_BLOC_PC[bloc] : nom;
}
