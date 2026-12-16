import { clairEstPrive, lireClairPrive, type CoursClair } from "./clair-prive.ts";
import { rubriqueDemandee } from "./clair-regles.ts";

type Tier = "gratuit" | "standard" | "premium";

export type ExtraitClair = { title: string; excerpt: string };
type PartieCours = { tier: Tier; text: string };
type ExtensionCours = { index: number; partLabel: string; content: string };

const BASE = "https://thunderous-cat-38ee13.netlify.app";
const MAXIMUM_SOURCE = 1_500_000;
const RANG: Record<Tier, number> = { gratuit: 0, standard: 1, premium: 2 };
const STOP = new Set([
  "avec", "dans", "elle", "elles", "est", "faire", "pour", "plus", "quel", "quelle", "quels", "quelles",
  "que", "qui", "quoi", "sans", "sont", "sur", "tout", "tous", "une", "des", "les", "aux", "par", "mon",
  "cours", "exercice", "exercices", "explique", "aide", "comment", "pourquoi", "donne", "moi", "peux", "veux",
]);

function normaliser(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr");
}

function attribut(attrs: string, nom: string): string {
  const nomSecurise = nom.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = attrs.match(new RegExp(`(?:^|\\s)${nomSecurise}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? "";
}

function decoderEntites(value: string): string {
  const noms: Record<string, string> = {
    amp: "&", apos: "'", gt: ">", lt: "<", nbsp: " ", quot: '"', rsquo: "’", lsquo: "‘",
    rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…", times: "×", divide: "÷",
  };
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entite, code: string) => {
    if (code[0] === "#") {
      const hex = code[1]?.toLowerCase() === "x";
      const point = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
      try { return Number.isFinite(point) ? String.fromCodePoint(point) : entite; } catch { return entite; }
    }
    return noms[code.toLowerCase()] ?? entite;
  });
}

function texteHtml(html: string): string {
  return decoderEntites(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
      .replace(/<br\s*\/?\s*>/gi, "\n")
      .replace(/<\/(?:p|h[1-6]|li|div|section|article|tr|ul|ol|details)\s*>/gi, "\n")
      .replace(/<[^>]*>/g, " ")
      .replace(/[\t\f\v ]+/g, " ")
      .replace(/ *\n */g, "\n")
  ).replace(/\n{3,}/g, "\n\n").trim();
}

function extraireParts(article: string, tier: Tier): PartieCours[] {
  const divs = /<\/?div\b[^>]*>/gi;
  const parts: PartieCours[] = [];
  let active: { start: number; depth: number; tier: Tier } | null = null;
  let token: RegExpExecArray | null;

  while ((token = divs.exec(article))) {
    const estFermeture = /^<\//.test(token[0]);
    if (!active) {
      if (estFermeture) continue;
      const attrs = token[0].slice(4, -1);
      const classes = attribut(attrs, "class").split(/\s+/);
      const niveau = attribut(attrs, "data-level").toLowerCase() as Tier;
      if (!classes.includes("resource-part") || !Object.hasOwn(RANG, niveau) || RANG[niveau] > RANG[tier]) continue;
      active = { start: token.index, depth: 1, tier: niveau };
      continue;
    }

    if (estFermeture) active.depth -= 1;
    else if (!/\/\s*>$/.test(token[0])) active.depth += 1;

    if (active.depth === 0) {
      const contenu = texteHtml(article.slice(active.start, divs.lastIndex));
      if (contenu) parts.push({ tier: active.tier, text: contenu });
      active = null;
    }
  }
  return parts;
}

// Nom lisible et mots associés à chaque matière : la matière n'apparaît que dans l'en-tête
// de la fiche, que la recherche ne lisait pas (une question « cours de français » ne trouvait rien).
const MATIERES: Record<string, { nom: string; mots: string }> = {
  francais: { nom: "Français", mots: "français francais langue grammaire conjugaison orthographe lecture rédaction dissertation résumé commentaire argumentatif" },
  maths: { nom: "Mathématiques", mots: "mathématiques mathematiques maths math algèbre géométrie" },
  physique: { nom: "Physique-Chimie", mots: "physique chimie physique-chimie pc" },
  svt: { nom: "SVT", mots: "svt sciences vie terre biologie géologie" },
  histoire: { nom: "Histoire", mots: "histoire" },
  geographie: { nom: "Géographie", mots: "géographie geographie géo" },
  anglais: { nom: "Anglais", mots: "anglais english" },
  allemand: { nom: "Allemand", mots: "allemand" },
  espagnol: { nom: "Espagnol", mots: "espagnol" },
  philosophie: { nom: "Philosophie", mots: "philosophie philo" },
  edhc: { nom: "EDHC", mots: "edhc civique citoyenneté" },
  tice: { nom: "TICE", mots: "tice informatique" },
  technique: { nom: "Enseignement technique", mots: "technique technologie" },
  arts: { nom: "Arts", mots: "arts dessin" },
  musique: { nom: "Musique", mots: "musique" },
  eps: { nom: "EPS", mots: "eps sport" },
};

// Les codes de L'École regroupent ou renomment certaines matières de Clair.
const MATIERES_ECOLE: Record<string, string[]> = {
  ...Object.fromEntries(Object.entries(MATIERES).map(([code, m]) => [code, [m.nom, m.mots]])),
  pc: [MATIERES.physique.mots],
  philo: [MATIERES.philosophie.mots],
  hg: [MATIERES.histoire.mots, MATIERES.geographie.mots],
  informatique: [MATIERES.tice.mots],
  "arts-plastiques": [MATIERES.arts.mots],
};

function matieresFiche(attrs: string) {
  const codes = attribut(attrs, "data-subject").toLowerCase().split(/\s+/).filter((code) => Object.hasOwn(MATIERES, code));
  return {
    nom: codes.map((code) => MATIERES[code].nom).join(", "),
    mots: codes.map((code) => `${MATIERES[code].nom} ${MATIERES[code].mots}`).join(" "),
  };
}

function serieEleve(nomNiveau: string): { classe: "3e" | "terminale"; serie: string | null } | null {
  const nom = normaliser(nomNiveau);
  if (/troisieme|\b3e\b|\b3eme\b/.test(nom)) return { classe: "3e", serie: null };
  if (!nom.includes("terminale")) return null;
  const correspondance = nom.match(/\bterminale\s+([a-z]\s*\d?)/);
  return { classe: "terminale", serie: correspondance?.[1]?.replace(/\s/g, "").toUpperCase() ?? null };
}

function motsQuestion(question: string): string[] {
  return [...new Set(normaliser(question).replace(/[^a-z0-9]+/g, " ").split(/\s+/))]
    .filter((mot) => mot.length >= 3 && !STOP.has(mot))
    .slice(0, 14);
}

function scoreTexte(text: string, mots: string[], poids: number): number {
  const normalise = normaliser(text);
  return mots.reduce((total, mot) => total + (normalise.includes(mot) ? poids : 0), 0);
}

function extraireExtensions(js: string): ExtensionCours[] {
  const debut = js.indexOf("window.clairLessonExtensions");
  if (debut < 0) return [];
  const fin = js.indexOf("window.clairTeachingNotes", debut);
  const sectionLecons = js.slice(debut, fin < 0 ? js.length : fin);
  const debutObjet = sectionLecons.indexOf("{");
  if (debutObjet < 0) return [];

  const objet = sectionLecons.slice(debutObjet + 1);
  const groupes = /(?:^|\n)\s*"(\d+)"\s*:\s*\[([\s\S]*?)\n\s*\](?=\s*,|\s*})/g;
  const extensions: ExtensionCours[] = [];
  let groupe: RegExpExecArray | null;

  while ((groupe = groupes.exec(objet))) {
    const index = Number(groupe[1]);
    const fiches = /\{\s*id:\s*"[^"]+"([\s\S]*?)content:\s*`([\s\S]*?)`\s*\}/g;
    let fiche: RegExpExecArray | null;
    while ((fiche = fiches.exec(groupe[2]))) {
      const partLabel = fiche[1].match(/\bpartLabel:\s*"([^"]+)"/)?.[1] ?? "";
      const content = texteHtml(fiche[2]);
      if (content) extensions.push({ index, partLabel, content });
    }
  }

  const debutNotes = js.indexOf("window.clairTeachingNotes");
  if (debutNotes >= 0) {
    const notes = js.slice(debutNotes);
    const fichesNotes = /\{\s*progressId:\s*"(\d+)"([\s\S]*?)content:\s*`([\s\S]*?)`\s*\}/g;
    let note: RegExpExecArray | null;
    while ((note = fichesNotes.exec(notes))) {
      const partLabel = note[2].match(/\bpartLabel:\s*"([^"]+)"/)?.[1] ?? "";
      const content = texteHtml(note[3]);
      if (content) extensions.push({ index: Number(note[1]), partLabel, content });
    }
  }
  return extensions;
}

function extraireConnaissances(
  html: string,
  extensions: ExtensionCours[],
  niveau: string,
  question: string,
  tier: Tier
): ExtraitClair[] {
  const cible = serieEleve(niveau);
  if (!cible) return [];
  const mots = motsQuestion(question);
  const articles = /<article\b([^>]*)>([\s\S]*?)<\/article\s*>/gi;
  const ressources: Array<{ title: string; topic: string; excerpt: string; score: number }> = [];
  let indexRessource = 0;
  let match: RegExpExecArray | null;

  while ((match = articles.exec(html))) {
    const attrs = match[1];
    if (!attribut(attrs, "class").split(/\s+/).includes("resource-card")) continue;
    const indexCourant = indexRessource++;
    if (attribut(attrs, "data-class") !== cible.classe) continue;
    const series = attribut(attrs, "data-series").split(/\s+/).filter(Boolean);
    if (cible.serie && !series.includes("all") && !series.includes(cible.serie)) continue;

    const body = match[2];
    const matiere = matieresFiche(attrs);
    const titreFiche = texteHtml(body.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i)?.[1] ?? "Ressource de cours");
    const title = matiere.nom ? `${matiere.nom} — ${titreFiche}` : titreFiche;
    const topic = texteHtml(body.match(/<p\b[^>]*class="[^"]*card-topic[^"]*"[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? "");
    const summary = texteHtml(body.match(/<p\b[^>]*class="[^"]*card-summary[^"]*"[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? "");
    const parts = extraireParts(body, tier);
    const ajouts = extensions
      .filter((extension) => extension.index === indexCourant)
      .filter((extension) => {
        if (!extension.partLabel || !cible.serie) return true;
        const serieExtension = extension.partLabel.match(/^\s*([A-Z]\s*\d?)/i)?.[1]?.replace(/\s/g, "").toUpperCase();
        return !serieExtension || serieExtension === cible.serie;
      })
      .map((extension) => extension.content);
    parts.push(...ajouts.map((text) => ({ tier: "gratuit" as const, text })));
    if (parts.length === 0) continue;
    const cours = parts.map((part) => part.text).join("\n\n");
    const sectionsParOffre = (["gratuit", "standard", "premium"] as const)
      .filter((niveauOffre) => RANG[niveauOffre] <= RANG[tier])
      .flatMap((niveauOffre) => parts
        .filter((partie) => partie.tier === niveauOffre)
        .sort((a, b) => scoreTexte(b.text, mots, 1) - scoreTexte(a.text, mots, 1))
        .slice(0, 2)
        .map((partie) => `${niveauOffre === "gratuit" ? "Cours Gratuit" : niveauOffre === "standard" ? "Exercices Standard" : "Préparation Premium"}\n${partie.text.slice(0, 2200)}`));
    const extrait = [topic, ...sectionsParOffre].filter(Boolean).join("\n\n").slice(0, 7400);
    ressources.push({
      title,
      topic,
      excerpt: extrait,
      score: scoreTexte(matiere.mots, mots, 10) + scoreTexte(title, mots, 7) + scoreTexte(topic, mots, 4)
        + scoreTexte(summary, mots, 3) + scoreTexte(cours, mots, 1),
    });
  }

  // Une fiche sans aucun lien avec la question n'est pas envoyée : sinon le tuteur recevait
  // des fiches d'une autre matière et en déduisait que la matière demandée n'existait pas.
  return ressources.filter((r) => r.score > 0).sort((a, b) => b.score - a.score).slice(0, 2)
    .map(({ title, excerpt }) => ({ title, excerpt }));
}

async function lireSourcePublique(fichier: "" | "lessons.js", type: "text/html" | "text/javascript"): Promise<string | null> {
  try {
    const response = await fetch(`${BASE}/${fichier}`, {
      headers: { Accept: type },
      cache: "force-cache",
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok || Number(response.headers.get("content-length") ?? 0) > MAXIMUM_SOURCE) return null;
    const html = await response.text();
    return html.length <= MAXIMUM_SOURCE ? html : null;
  } catch {
    return null;
  }
}

/** Clair privé : la classe exacte de l'élève, la matière, la rubrique demandée, et seulement ce qui est payé. */
export function choisirCoursClair(cours: CoursClair[], input: RechercheClair): ExtraitClair[] {
  const mots = motsQuestion(input.question);
  const rubrique = rubriqueDemandee(input.question);
  const permis = (c: CoursClair) =>
    RANG[c.offre] <= RANG[input.tier]
    || (c.offre !== "premium" && Boolean(input.payees?.toutes.includes(c.matiere)))
    || Boolean(input.payees?.premium.includes(c.matiere));
  return cours
    .filter((c) => input.code && c.classes?.includes(input.code) && (!input.matiere || c.matiere === input.matiere) && permis(c))
    .map((c) => {
      const matiere = Object.values(MATIERES_ECOLE[c.matiere] ?? [c.matiere]).join(" ");
      const note = scoreTexte(matiere, mots, 5) + scoreTexte(`${c.titre} ${c.mots_cles.join(" ")}`, mots, 5) + scoreTexte(c.contenu, mots, 1);
      return { title: c.titre, excerpt: c.contenu.slice(0, 5000), note: c.type === rubrique ? note * 2 : note };
    })
    .filter((c) => c.note > 0)
    .sort((a, b) => b.note - a.note)
    .slice(0, 2)
    .map(({ title, excerpt }) => ({ title, excerpt }));
}

type RechercheClair = {
  niveau: string;
  question: string;
  tier: Tier;
  /** Code de la classe, par exemple TLE_D. */
  code?: string | null;
  /** Matière du cours en train d'être donné. */
  matiere?: string | null;
  /** Codes des matières payées avec LEI Spécial. */
  payees?: { toutes: string[]; premium: string[] };
};

export async function chercherConnaissancesClair(input: RechercheClair): Promise<ExtraitClair[]> {
  if (clairEstPrive()) return choisirCoursClair((await lireClairPrive())?.cours ?? [], input);
  const [html, js] = await Promise.all([
    lireSourcePublique("", "text/html"),
    lireSourcePublique("lessons.js", "text/javascript"),
  ]);
  return html
    ? extraireConnaissances(html, js ? extraireExtensions(js) : [], input.niveau, input.question, input.tier)
    : [];
}
