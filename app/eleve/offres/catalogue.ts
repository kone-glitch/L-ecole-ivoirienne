export const DUREES = [
  { id: "jour", titre: "Jour" },
  { id: "semaine", titre: "Semaine" },
  { id: "mois", titre: "Mois" },
  { id: "annee", titre: "An" },
] as const;

export type Duree = (typeof DUREES)[number]["id"];

export type Forfait = {
  id: number;
  tier: string;
  period: string;
  price_xof: number;
  duration_days: number;
};

export type CarteOffre = { id: "gratuit" | "standard" | "premium"; titre: string; avantages: string[] };

export function dureeInitiale(forfaits: Forfait[]): Duree {
  const disponibles = new Set(forfaits.map((p) => p.period));
  return disponibles.has("mois") ? "mois" : DUREES.find((p) => disponibles.has(p.id))?.id ?? "mois";
}

const formatMonnaie = new Intl.NumberFormat("fr-FR");
export const prixOffre = (prix: number) => formatMonnaie.format(prix) + " FCFA";
