export type MessageIA = { role: "system" | "user" | "assistant"; content: string };

export type AgentIA = {
  id: string;
  name: string;
  for_students: boolean;
  rules: string;
  primary_model: string | null;
  fallback_model: string | null;
  max_output_tokens: number;
};

export type ModeleIA = {
  id: string;
  input_usd_per_m: number;
  output_usd_per_m: number;
  reasoning: boolean;
};

export type Facturation = "oui" | "non" | "inconnu";

export type ResultatFournisseur = {
  facture: Facturation;
  cout: number | null;
  jetonsEntree: number | null;
  jetonsSortie: number | null;
  generationId: string | null;
} & (
  | { ok: true; texte: string; tronque: boolean }
  | { ok: false; code: string; essayerAutre: boolean }
);

export type Fournisseur = (demande: {
  modele: ModeleIA;
  messages: MessageIA[];
  maxSortie: number;
}) => Promise<ResultatFournisseur>;

// Accès aux données : remplacé par une base locale dans les tests.
export type Depot = {
  agent(id: string): Promise<AgentIA | null>;
  modele(id: string): Promise<ModeleIA | null>;
  reserver(d: {
    agentId: string;
    modeleId: string;
    utilisateurId: string | null;
    jetonsEntree: number;
    jetonsSortie: number;
  }): Promise<{ statut: string; usageId: string | null }>;
  terminer(usageId: string, r: ResultatFournisseur): Promise<void>;
};
