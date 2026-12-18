export type ReponseChrono = string | number | null;
export type QuestionChrono = {
  id: string;
  question: string;
  exercice: string | null;
  ecrite: boolean;
  choices: string[];
};
export type EtatQuizChrono =
  | { statut: "indisponible" | "ferme" | "invalide" | "erreur" | "sauve" | "limite" }
  | { statut: "termine"; resultat: string }
  | { statut: "pret"; duree: number; ferme: string | null }
  | { statut: "cours"; echeance: string; serveur: string; questions: QuestionChrono[]; reponses: Record<string, ReponseChrono> };
