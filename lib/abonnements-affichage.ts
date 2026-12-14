export type LimitesOffre = {
  tier: string;
  ai_questions_per_day: number;
  quizzes_per_day: number | null;
  max_children: number;
  can_download: boolean;
  detailed_ai: boolean;
  full_dashboard: boolean;
};

export const NOMS_OFFRES: Record<string, string> = {
  gratuit: "Gratuit",
  standard: "Standard",
  premium: "Premium",
};

export const NOMS_PERIODES: Record<string, string> = {
  jour: "Journalier",
  semaine: "Hebdomadaire",
  mois: "Mensuel",
  annee: "Annuel",
};

export const MESSAGES_PAR_ECHANGE = 2;

export function messagesEstimesPourEchanges(echanges: number): number {
  return echanges * MESSAGES_PAR_ECHANGE;
}

export function avantagesOffre(limites?: LimitesOffre | null): string[] {
  if (!limites) return [];

  return [
    `${limites.ai_questions_per_day} échanges au tuteur par jour (jusqu’à ${messagesEstimesPourEchanges(limites.ai_questions_per_day)} messages question + réponse)`,
    limites.tier === "gratuit"
      ? "1 quiz par jour"
      : limites.quizzes_per_day == null
      ? "Quiz illimités"
      : `${limites.quizzes_per_day} quiz par jour`,
    limites.can_download ? "Cours et réponses à télécharger" : "Lecture en ligne",
    limites.full_dashboard ? "Suivi complet pour les parents" : "Suivi simple pour les parents",
    `Jusqu’à ${limites.max_children} enfant${limites.max_children === 1 ? "" : "s"} pour un compte parent`,
    ...(limites.detailed_ai ? ["Explications détaillées du tuteur IA"] : []),
  ];
}

export function lireIdForfait(valeur: unknown): number | null {
  const texte = String(valeur ?? "").trim();
  if (!/^[1-9]\d*$/.test(texte)) return null;
  const id = Number(texte);
  return Number.isSafeInteger(id) ? id : null;
}

export function dureeForfait(jours: number | null | undefined): string {
  if (!Number.isSafeInteger(jours) || !jours || jours < 1) return "Durée non renseignée";
  return `${jours} jour${jours === 1 ? "" : "s"}`;
}
