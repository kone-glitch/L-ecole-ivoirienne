// Règles d'affichage des récompenses et de LEI Spécial. Le montant facturé est toujours recalculé par la base.

/** Même calcul que public.credit_partiel : il reste au moins 200 FCFA à encaisser. */
export const creditPartiel = (solde: number, montant: number) =>
  Math.max(0, Math.floor(Math.min(solde, montant - 200) / 5) * 5);

export type Niveau = "standard" | "premium";
export const NIVEAUX = ["standard", "premium"] as const;
export const NOMS_NIVEAUX = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" } as const;
export const nomDuree = (jours: number) => ({ 1: "1 jour", 7: "1 semaine", 30: "1 mois", 365: "1 an" })[jours] ?? `${jours} jours`;

/** Choix faits à l'inscription : « matière:formule », 0 pour Gratuit. Rien n'est acheté ici. */
export function lireChoix(brut: unknown): Ligne[] {
  if (typeof brut !== "string" || brut.length > 400 || !/^\d{1,6}:\d{1,6}(,\d{1,6}:\d{1,6}){0,19}$/.test(brut)) return [];
  return brut.split(",").map((c) => c.split(":").map(Number)).map(([matiere, formule]) => ({ matiere, formule }));
}

export type LigneCatalogue = {
  subject_id: number;
  matiere: string;
  formule_id: number;
  formule: string;
  duree_jours: number;
  seances: number;
  minutes: number;
  questions_jour: number;
  avantages: string | null;
  prix_xof: number;
  niveau: Niveau;
};
export type Ligne = { matiere: number; formule: number };
export type Devis = {
  lignes: { matiere: number; nom: string; formule: string; duree_jours: number; seances: number; minutes: number; prix_xof: number }[];
  sous_total_xof: number;
  reduction: string | null;
  reduction_pct: number;
  total_xof: number;
};
export type Demande = { parcours: "scolaire" | "concours"; concoursId: number | null; lignes: Ligne[] };

const entier = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) > 0 && (n as number) < 1_000_000;

/** Ne garde que le parcours, les matières et les formules : ni prix, ni agent. */
export function lireDemande(brut: unknown): Demande | null {
  const d = brut as Partial<Demande> | null;
  if (!d || (d.parcours !== "scolaire" && d.parcours !== "concours") || !Array.isArray(d.lignes)) return null;
  if (d.lignes.length < 1 || d.lignes.length > 20) return null;
  if (!d.lignes.every((l) => entier(l?.matiere) && entier(l?.formule))) return null;
  const concoursId = d.parcours === "concours" ? d.concoursId ?? null : null;
  if (d.parcours === "concours" && !entier(concoursId)) return null;
  return { parcours: d.parcours, concoursId, lignes: d.lignes.map(({ matiere, formule }) => ({ matiere, formule })) };
}

export const ERREURS_SPECIAL: Record<string, string> = {
  compte: "Ce compte ne peut pas souscrire à LEI Spécial.",
  ferme: "LEI Spécial n’est pas encore ouvert.",
  general_requis: "Un abonnement général actif est nécessaire pour cette offre.",
  invalide: "Ta sélection n’est pas valide. Choisis au moins une matière.",
  indisponible: "Une matière choisie n’est plus disponible. Actualise la page.",
  prix_change: "Le prix vient de changer. Vérifie le nouveau montant avant de payer.",
  paiement: "Le paiement est temporairement indisponible. Réessaie plus tard.",
};
