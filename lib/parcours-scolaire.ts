export type ParcoursScolaire = "bepc" | "bac";

// Se fier à la classe attribuée, pas à son nom modifiable ou à une URL.
export function parcoursDeClasse(niveau: { code: string; exam: string | null } | null | undefined): ParcoursScolaire | null {
  if (niveau?.code === "3EME" && niveau.exam === "BEPC") return "bepc";
  if (niveau?.exam === "BAC" && (niveau.code === "TLE" || niveau.code.startsWith("TLE_"))) return "bac";
  return null;
}
