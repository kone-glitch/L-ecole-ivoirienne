// Règles du module concours, sans accès aux données : utilisées par les pages et testées seules.
export type StatutSession = "ouvert" | "annonce" | "a_venir" | "cloture" | "a_confirmer";
export type SessionConcours = {
  id: number;
  libelle: string;
  statut: StatutSession;
  debut: string | null;
  fin: string | null;
  frais_xof: number | null;
  source_url: string | null;
  verifie_le: string | null;
};

export const STATUTS: Record<StatutSession, string> = {
  ouvert: "Inscriptions officiellement ouvertes",
  annonce: "Concours annoncé",
  a_venir: "Concours à venir",
  cloture: "Inscriptions clôturées",
  a_confirmer: "Session à confirmer",
};
export const NIVEAUX: Record<string, string> = { primaire: "Fin du primaire", bepc: "BEPC", bac: "Baccalauréat", superieur: "Études supérieures" };
export const ETUDES: Record<string, string> = { college: "Collège", bepc: "BEPC", bac: "Baccalauréat", superieur: "Études supérieures" };

// Conditions d'ouverture d'une préparation, calculées par la base. VICTOR les présente à l'administration.
export const CONTROLES: Record<string, string> = {
  officiel: "Concours identifié, avec organisme, source officielle et date de vérification",
  epreuves: "Épreuves officielles renseignées",
  matieres: "Matières identifiées",
  ressources: "Au moins une leçon validée et active pour chaque matière",
  programme: "Programme de préparation validé par l’administration",
  tuteur: "Tuteur spécialisé construit, testé et activé",
  inscription: "Fiche publiée et inscription ouverte",
};
export const nomPrepa = (c: { nom: string; nom_prepa: string | null }) => c.nom_prepa ?? `Prépa ${c.nom}`;
export const simplifier = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export type CarteCatalogue = {
  slug: string; prepa: string; nom: string; organisme: string | null; niveau: string | null;
  categorie: string | null; icone: string; statut: StatutSession; disponible: boolean;
};
export type Filtres = { q: string; domaine: string; niveau: string; dispo: string };
export function filtrerCatalogue(cartes: CarteCatalogue[], f: Filtres): CarteCatalogue[] {
  const mots = simplifier(f.q).split(/\s+/).filter(Boolean);
  return cartes.filter((c) => {
    const texte = simplifier(`${c.prepa} ${c.nom} ${c.organisme ?? ""} ${c.categorie ?? ""}`);
    return mots.every((m) => texte.includes(m)) && (!f.domaine || c.categorie === f.domaine) && (!f.niveau || c.niveau === f.niveau)
      && (!f.dispo || c.disponible === (f.dispo === "oui"));
  });
}
export const MOMENTS: Record<string, string> = { matin: "le matin", "apres-midi": "l’après-midi", soir: "le soir" };
export const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

// Abidjan est à l'heure UTC toute l'année.
export const aujourdhui = () => new Date().toISOString().slice(0, 10);

// Une session « ouverte » dont les dates sont passées ou futures n'est jamais affichée comme ouverte.
export function statutReel(s: Pick<SessionConcours, "statut" | "debut" | "fin">, jour = aujourdhui()): StatutSession {
  if (s.statut === "a_confirmer") return s.statut;
  if (s.fin && s.fin < jour) return "cloture";
  if (s.statut === "ouvert" && s.debut && s.debut > jour) return "a_venir";
  return s.statut;
}

const ORDRE: StatutSession[] = ["ouvert", "annonce", "a_venir", "cloture", "a_confirmer"];
export function statutConcours(sessions: Pick<SessionConcours, "statut" | "debut" | "fin">[], jour = aujourdhui()): StatutSession {
  const reels = sessions.map((s) => statutReel(s, jour));
  return ORDRE.find((s) => reels.includes(s)) ?? "a_confirmer";
}

// Jour ISO : 1 = lundi … 7 = dimanche. La séance du jour même compte.
export function prochaineSeance(jours: number[], maintenant = new Date()): { jour: number; dans: number } | null {
  const courant = maintenant.getUTCDay() || 7;
  for (let dans = 0; dans < 7; dans++) {
    const jour = ((courant - 1 + dans) % 7) + 1;
    if (jours.includes(jour)) return { jour, dans };
  }
  return null;
}

export const dateFr = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export const slugValide = (s: unknown): s is string => typeof s === "string" && /^[a-z][a-z0-9-]{1,59}$/.test(s);

const texte = (f: FormData, nom: string, max: number) => String(f.get(nom) ?? "").replace(/\r\n/g, "\n").trim().slice(0, max) || null;

// Premier entretien : réponses du candidat, jamais l'agent.
export function lireEntretien(f: FormData) {
  const jours = [...new Set(f.getAll("jour").map(Number))].filter((j) => Number.isInteger(j) && j >= 1 && j <= 7).sort();
  const niveau = String(f.get("niveau_etudes") ?? "");
  const moment = String(f.get("moment") ?? "");
  const specialite = Number(f.get("specialite_id")) || null;
  if (!Object.hasOwn(ETUDES, niveau)) return { ok: false as const, erreur: "Choisis ton niveau d’études." };
  if (jours.length === 0) return { ok: false as const, erreur: "Choisis au moins un jour de préparation." };
  if (!Object.hasOwn(MOMENTS, moment)) return { ok: false as const, erreur: "Choisis le moment qui te convient." };
  return {
    ok: true as const,
    valeurs: {
      niveau_etudes: niveau,
      diplome: texte(f, "diplome", 120),
      difficultes: texte(f, "difficultes", 600),
      objectifs: texte(f, "objectifs", 600),
      jours,
      moment,
      specialite_id: specialite,
    },
  };
}
