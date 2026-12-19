// Lecture des cours écrits sur Clair (cours.json) ou envoyés par fichier. Le contenu reste une
// proposition : seul l'administrateur principal peut le rendre utilisable par le tuteur.

export const TAILLE_MAX_COURS = 4_000_000;
const LECONS_MAX = 2000;
export const CONTENU_MAX = 5000;
// Limite du catalogue scolaire (distincte de la limite des extraits du tuteur).
export const CONTENU_LECON_MAX = 50000;
const GENRES = ["cours", "methode", "formule", "exercice", "erreurs"];
const OFFRES = ["gratuit", "standard", "premium"];

export type OrigineCours = "clair" | "fichier";
export type CoursPropose = {
  id: string;
  level_ids: number[]; // classes, ou bien concours : une leçon n'appartient qu'à une seule zone
  concours_ids: number[];
  subject_id: number;
  chapitre: string | null;
  titre: string;
  genre: string;
  offre: string;
  mots_cles: string[];
  contenu: string;
  source: string;
  numero?: number; // numéro de leçon, demandé seulement par l'écran Leçons
  quiz?: string; // quiz de la leçon, au format de l'écran Quiz (écran Leçons seulement)
};

const ligne = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const texteLong = (v: unknown) =>
  typeof v === "string"
    ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim()
    : "";

// Tout ou rien : une seule erreur refuse le fichier, pour ne jamais proposer un cours incomplet.
export function lireCours(
  texte: string,
  origine: OrigineCours,
  niveaux: { id: number; code: string }[],
  matieres: { id: number; slug: string }[],
  concours: { id: number; slug: string }[] = [],
  // Clair privé : les contenus payants y sont permis, et une matière que L'École n'enseigne pas est laissée de côté.
  prive = false,
  usage: "connaissances" | "lecons" = "connaissances",
): { ok: true; lecons: CoursPropose[] } | { ok: false; erreurs: string[] } {
  let donnees: unknown;
  try {
    donnees = JSON.parse(texte.replace(/^﻿/, ""));
  } catch {
    return { ok: false, erreurs: ["Le fichier n'est pas un JSON valide."] };
  }
  if (!Array.isArray(donnees) || donnees.length === 0)
    return { ok: false, erreurs: ["Le fichier doit contenir une liste de leçons."] };
  if (donnees.length > LECONS_MAX) return { ok: false, erreurs: [`Le fichier dépasse ${LECONS_MAX} leçons.`] };

  const niveauDe = new Map(niveaux.map((n) => [n.code.toUpperCase(), n.id]));
  const matiereDe = new Map(matieres.map((m) => [m.slug.toLowerCase(), m.id]));
  const concoursDe = new Map(concours.map((c) => [c.slug.toLowerCase(), c.id]));
  const contenuMax = usage === "lecons" && origine === "fichier" ? CONTENU_LECON_MAX : CONTENU_MAX;
  const vus = new Set<string>();
  const lecons: CoursPropose[] = [];
  const erreurs: string[] = [];

  donnees.forEach((brut, i) => {
    const l = (brut && typeof brut === "object" ? brut : {}) as Record<string, unknown>;
    const id = ligne(l.id);
    const signaler = (m: string) => {
      erreurs.push(`Leçon ${i + 1}${id ? ` (${id.slice(0, 40)})` : ""} : ${m}`);
    };
    if (!/^[a-z0-9][a-z0-9-]{2,79}$/.test(id))
      return signaler("« id » doit contenir de 3 à 80 lettres minuscules, chiffres ou tirets.");
    if (vus.has(id)) return signaler("cet « id » est déjà utilisé.");
    vus.add(id);

    if ((l.classes === undefined) === (l.concours === undefined))
      return signaler("indique « classes » ou « concours », jamais les deux : une leçon n'appartient qu'à une seule zone.");
    const pourConcours = l.concours !== undefined;
    const liste = pourConcours ? l.concours : l.classes;
    const codes = Array.isArray(liste) ? liste.map((c) => (pourConcours ? ligne(c).toLowerCase() : ligne(c).toUpperCase())) : [];
    if (codes.length === 0 || codes.length > 30)
      return signaler(`« ${pourConcours ? "concours" : "classes"} » doit être une liste de codes.`);
    const connus = pourConcours ? concoursDe : niveauDe;
    const inconnu = codes.find((c) => !connus.has(c));
    if (inconnu !== undefined) return signaler(`${pourConcours ? "concours inconnu" : "classe inconnue"} « ${inconnu.slice(0, 60)} ».`);
    const ids = [...new Set(codes.map((c) => connus.get(c)!))];
    const matiere = ligne(l.matiere).toLowerCase();
    const subject_id = matiereDe.get(matiere);
    if (!subject_id && prive) return;
    if (!subject_id) return signaler(`matière inconnue « ${matiere.slice(0, 30)} ».`);

    const titre = ligne(l.titre);
    if (titre.length < 3 || titre.length > 200) return signaler("le titre doit contenir entre 3 et 200 caractères.");
    const chapitre = ligne(l.chapitre);
    if (chapitre.length > 200) return signaler("le chapitre dépasse 200 caractères.");
    const genre = ligne(l.type ?? "cours").toLowerCase();
    if (!GENRES.includes(genre)) return signaler(`type inconnu. Types possibles : ${GENRES.join(", ")}.`);
    const offre = ligne(l.offre ?? "gratuit").toLowerCase();
    if (!OFFRES.includes(offre)) return signaler("offre inconnue : gratuit, standard ou premium.");
    if (origine === "clair" && !prive && offre !== "gratuit")
      return signaler("ce contenu est payant, mais Clair est public. Retire-le de Clair et envoie-le par fichier.");
    const contenu = texteLong(l.contenu);
    if (contenu.length < 30) return signaler("le contenu est trop court.");
    if (contenu.length > contenuMax)
      return signaler(`le contenu dépasse la limite de ${contenuMax.toLocaleString("fr-FR")} caractères.`);
    const source = ligne(l.source);
    if (source.length < 3 || source.length > 300) return signaler("la source (auteur ou programme) est obligatoire.");
    const numero = l.numero;
    if (numero !== undefined && !(Number.isInteger(numero) && Number(numero) >= 1 && Number(numero) <= 200))
      return signaler("« numero » doit être un nombre entier de 1 à 200.");
    const quiz = l.quiz === undefined ? undefined : texteLong(l.quiz);
    if (quiz !== undefined && (origine !== "fichier" || numero === undefined || quiz.length < 30 || quiz.length > 20000))
      return signaler("« quiz » n'est accepté que dans un fichier de leçons numérotées, en texte de 30 à 20 000 caractères.");
    const mots = l.mots_cles ?? [];
    if (!Array.isArray(mots) || mots.length > 40 || mots.some((m) => !ligne(m) || ligne(m).length > 80))
      return signaler("les mots-clés doivent être une liste de 40 textes courts au maximum.");

    lecons.push({
      id, level_ids: pourConcours ? [] : ids, concours_ids: pourConcours ? ids : [], subject_id, chapitre: chapitre || null, titre, genre, offre,
      mots_cles: [...new Set(mots.map(ligne))], contenu, source,
      ...(numero === undefined ? {} : { numero: Number(numero) }),
      ...(quiz === undefined ? {} : { quiz }),
    });
  });
  return erreurs.length ? { ok: false, erreurs } : { ok: true, lecons };
}

export function lireFichierLecons(texte: string, niveaux: { id: number; code: string }[], matieres: { id: number; slug: string }[]) {
  return lireCours(texte, "fichier", niveaux, matieres, [], false, "lecons");
}
