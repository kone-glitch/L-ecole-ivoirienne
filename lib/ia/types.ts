import type { Perimetre } from "./perimetre.ts";

export type MessageIA = { role: "system" | "user" | "assistant"; content: string };

export type AgentIA = {
  id: string;
  name: string;
  for_students: boolean;
  pedagogieMineur?: boolean;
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
  temperature?: number;
}) => Promise<ResultatFournisseur>;

export type DemandeIA = {
  agentId: string;
  messages: MessageIA[];
  utilisateurId?: string | null;
  maxSortie?: number;
  // Obligatoire pour qu'un agent destiné aux élèves rédige une réponse.
  perimetre?: Perimetre;
  // Fourni seulement après validation côté serveur de la leçon d’un élève.
  chapitreScolaireId?: number;
  // Tuteur de classe : consignes pédagogiques écrites par le serveur, qui limitent les réponses aux cours.
  cadre?: string;
  // Petite réponse de suite (« oui », « merci ») : payée sur le budget, non décomptée à l'élève.
  nonDecompte?: boolean;
  // Classement ou vérification : remplace les règles de l'agent, réponse d'un mot, jamais montrée à l'élève.
  controle?: string;
};

export type ReponseIA =
  | { ok: true; texte: string; tronque: boolean; modele: string; usageId: string }
  | { ok: false; code: string };

export type Executer = (demande: DemandeIA) => Promise<ReponseIA>;

// Accès aux données : remplacé par une base locale dans les tests.
export type Depot = {
  // Pour un tuteur, les modèles renvoyés sont ceux de l'abonnement de l'élève.
  agent(id: string, utilisateurId: string | null, chapitreScolaireId?: number): Promise<AgentIA | null>;
  modele(id: string): Promise<ModeleIA | null>;
  reserver(d: {
    agentId: string;
    modeleId: string;
    utilisateurId: string | null;
    jetonsEntree: number;
    jetonsSortie: number;
    objet: "reponse" | "controle";
    chapitreScolaireId?: number;
  }): Promise<{ statut: string; usageId: string | null }>;
  terminer(usageId: string, r: ResultatFournisseur): Promise<void>;
};
