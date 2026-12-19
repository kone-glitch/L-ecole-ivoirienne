export type LimitesOffre = {
  tier: string;
  ai_questions_per_day: number;
  school_tokens_per_day?: number | null;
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

/** Ce que l’offre Gratuit ne comprend pas. */
export const SANS_BIBLIOTHEQUE = "Sans accès à la bibliothèque ni aux quiz de découverte. Les examens ne sont pas inclus.";

export function accesGratuit(bibliotheque: boolean): string {
  return bibliotheque
    ? "Trois leçons Standard maximum par matière. Remets le quiz de la leçon pour ouvrir la suivante. À partir de la quatrième, un abonnement est nécessaire. Les examens ne sont pas inclus."
    : SANS_BIBLIOTHEQUE;
}

/** Documents et réponses inclus, sans annoncer des cours quand la bibliothèque est vide. */
export function accesDocuments(telechargement: boolean, bibliotheque: boolean): string {
  if (telechargement) {
    return bibliotheque
      ? "Documents publiés pour ta classe et réponses du tuteur à télécharger"
      : "Réponses du tuteur à télécharger";
  }
  return bibliotheque ? "Documents publiés pour ta classe à lire en ligne" : "Réponses du tuteur à lire en ligne";
}

export function avantagesOffre(limites: LimitesOffre | null | undefined, bibliotheque: boolean): string[] {
  if (!limites) return [];

  return [
    limites.school_tokens_per_day != null
      ? `${limites.school_tokens_per_day.toLocaleString("fr-CI")} tokens par jour pour le tuteur scolaire`
      : `${limites.ai_questions_per_day} échanges au tuteur par jour (jusqu’à ${messagesEstimesPourEchanges(limites.ai_questions_per_day)} messages question + réponse)`,
    limites.tier === "gratuit" ? accesGratuit(bibliotheque) : accesDocuments(limites.can_download, bibliotheque),
    "Espace parent pour suivre l’élève",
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

// Pour une même offre, compare l’année à douze mensualités actives.
export function economieForfaitAnnuel(
  forfait: { tier: string; period: string; price_xof: number },
  actifs: ReadonlyArray<{ tier: string; period: string; price_xof: number }>,
): number | null {
  if (forfait.period !== "annee" || !Number.isSafeInteger(forfait.price_xof) || forfait.price_xof < 1) return null;
  const mensuels = actifs.filter((f) => f.tier === forfait.tier && f.period === "mois");
  const mois = mensuels.length === 1 ? mensuels[0].price_xof : 0;
  const total = mois * 12;
  if (!Number.isSafeInteger(total) || total <= forfait.price_xof) return null;
  const remise = Math.round(100 * (total - forfait.price_xof) / total);
  return remise > 0 && remise < 100 ? remise : null;
}

export function libelleEconomieAnnuelle(
  forfait: Parameters<typeof economieForfaitAnnuel>[0],
  actifs: Parameters<typeof economieForfaitAnnuel>[1],
): string | null {
  const pct = economieForfaitAnnuel(forfait, actifs);
  return pct === null ? null : "−" + pct + " % par rapport à 12 mensualités";
}
