// Ce que L'École Ivoirienne publie pour Clair : uniquement des informations déjà visibles du public.
// Aucun prix, paiement, compte ni nom d'agent.

export const CLAIR = "https://thunderous-cat-38ee13.netlify.app";

const NOMS_OFFRES = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" } as const;
type Offre = keyof typeof NOMS_OFFRES;
const RANG: Offre[] = ["gratuit", "standard", "premium"];

// Les rubriques d'une matière : l'endroit exact où ranger une leçon, et où le tuteur la cherche.
export const RUBRIQUES = [
  { code: "cours", nom: "Cours et fiches" },
  { code: "methode", nom: "Méthodes" },
  { code: "formule", nom: "Formules" },
  { code: "exercice", nom: "Exercices corrigés" },
  { code: "erreurs", nom: "Erreurs à éviter" },
] as const;

/** Même règle que la recherche de la base (chercher_fiches). */
export function rubriqueDemandee(question: string): string | null {
  const q = question.toLowerCase();
  if (/exercice|entra[iî]n/.test(q)) return "exercice";
  if (/formule/.test(q)) return "formule";
  if (/m[ée]thode/.test(q)) return "methode";
  return /erreur|pi[èe]ge/.test(q) ? "erreurs" : null;
}

export type SourceCatalogue = {
  classes: { id: number; code: string; name: string; cycle: string | null; exam: string | null; is_open: boolean }[];
  matieres: { id: number; slug: string; name: string }[];
  liens: { level_id: number; subject_id: number }[];
  preparations: {
    id: number;
    slug: string;
    nom: string;
    domaine: string | null;
    niveau: string | null;
    disponible: boolean;
    programme: string | null;
    specialites: string[];
  }[];
  matieresConcours: { concours_id: number; subject_id: number }[];
  limites: { tier: string; can_download: boolean | null }[];
  specialOuvert: boolean;
  specialTelechargement: boolean;
};

export function construireCatalogue(s: SourceCatalogue, genereLe: string) {
  const matiere = new Map(s.matieres.map((m) => [m.id, m]));
  const codes = (ids: number[]) => [...new Set(ids)].flatMap((id) => matiere.get(id)?.slug ?? []).sort();
  return {
    version: 1,
    genere_le: genereLe,
    // Adresse d'une leçon : zone, classe ou préparation, matière, offre, rubrique. Exemple : ecole/TLE_D/maths/gratuit/cours
    adresse: "zone/classe-ou-preparation/matiere/offre/rubrique",
    rubriques: RUBRIQUES.map((r) => ({ ...r })),
    matieres: s.matieres.map((m) => ({ code: m.slug, nom: m.name })),
    classes: s.classes.map((c) => ({
      code: c.code,
      nom: c.name,
      cycle: c.cycle,
      serie: /^TLE_(.+)$/.exec(c.code)?.[1] ?? null,
      examen: c.exam && c.exam !== "AUCUN" ? c.exam : null,
      statut: c.is_open ? "ouverte" : "fermee",
      matieres: codes(s.liens.filter((l) => l.level_id === c.id).map((l) => l.subject_id)),
    })),
    preparations: s.preparations.map((p) => ({
      code: p.slug,
      nom: p.nom,
      domaine: p.domaine,
      niveau: p.niveau,
      specialites: p.specialites,
      programme: p.programme,
      matieres: codes(s.matieresConcours.filter((m) => m.concours_id === p.id).map((m) => m.subject_id)),
      statut: p.disponible ? "disponible" : "verrouillee",
    })),
    offres: [
      ...RANG.flatMap((code, rang) => {
        const limite = s.limites.find((l) => l.tier === code);
        return limite
          ? [{ code, nom: NOMS_OFFRES[code], statut: "disponible", contenus: RANG.slice(0, rang + 1), telechargement: Boolean(limite.can_download) }]
          : [];
      }),
      { code: "special", nom: "Spécial", statut: s.specialOuvert ? "disponible" : "verrouillee", contenus: ["matiere"], niveaux: Object.values(NOMS_OFFRES), telechargement: s.specialTelechargement },
    ],
  };
}
export type CatalogueClair = ReturnType<typeof construireCatalogue>;

// Codes écrits autrement sur Clair. Même correspondance pour les programmes et pour le contrôle.
export const ALIAS_MATIERES: Record<string, string> = {
  physique: "pc",
  philosophie: "philo",
  histoire: "hg",
  geographie: "hg",
  arts: "arts-plastiques",
  tice: "informatique",
};
export const matiereEcole = (code: string) => (Object.hasOwn(ALIAS_MATIERES, code) ? ALIAS_MATIERES[code] : code);

/** Relevé de la page publique de Clair : fiches, matières inconnues de l'École, contenus payants lisibles par tous. */
export function examinerClair(html: string, catalogue: CatalogueClair) {
  const fiches = [...html.matchAll(/<article\b[^>]*class="resource-card"[^>]*>/g)].map((m) => {
    const attribut = (nom: string) => new RegExp(`\\s${nom}="([^"]*)"`).exec(m[0])?.[1] ?? "";
    return { classe: attribut("data-class"), series: attribut("data-series").split(/\s+/), matieres: attribut("data-subject").split(/\s+/).filter(Boolean) };
  });
  const connues = new Set(catalogue.matieres.map((m) => m.code));
  const matieresInconnues = [...new Set(fiches.flatMap((f) => f.matieres))].filter((m) => !connues.has(matiereEcole(m))).sort();
  const classesSansFiche = catalogue.classes
    .filter((c) => c.statut === "ouverte")
    .filter((c) => !fiches.some((f) =>
      c.code === "3EME" ? f.classe === "3e" : c.serie !== null && f.classe === "terminale" && (f.series.includes("all") || f.series.includes(c.serie))))
    .map((c) => c.nom);
  return {
    fiches: fiches.length,
    matieresInconnues,
    classesSansFiche,
    payantsPublics: (html.match(/class="resource-part"[^>]*data-level="(?:standard|premium)"/g) ?? []).length,
    synchro: /<script[^>]*src="synchro\.js"/.test(html),
  };
}
