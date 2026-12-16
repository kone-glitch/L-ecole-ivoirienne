// Lecture du fichier des programmes publié sur Clair. Le contenu reste une proposition :
// seul l'administrateur principal peut le rendre utilisable par les tuteurs.

import { clairEstPrive, lireClairPrive } from "../clair-prive.ts";
import { CLAIR as SITE, matiereEcole } from "../clair-regles.ts";

const TAILLE_MAX = 2_000_000;
const LECONS_MAX = 5000;

export type LeconProposee = {
  level_id: number;
  subject_id: number;
  position: number;
  title: string;
  keywords: string[];
  source_url: string;
};

type Lecture = { ok: true; lecons: LeconProposee[] } | { ok: false; erreurs: string[] };

const propre = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

function lienHttps(v: string): boolean {
  try {
    return v.length <= 1000 && new URL(v).protocol === "https:" && /^https:\/\/[^\s"'<>]+$/.test(v);
  } catch {
    return false;
  }
}

// Tout ou rien : une seule erreur bloque l'import, pour ne jamais proposer un programme incomplet.
export function lireProgrammes(
  texte: string,
  niveaux: { id: number; code: string }[],
  matieres: { id: number; slug: string }[],
  // Clair privé : une matière que L'École n'enseigne pas est laissée de côté.
  prive = false,
): Lecture {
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
  const positions = new Map<string, number>();
  const vues = new Set<string>();
  const lecons: LeconProposee[] = [];
  const erreurs: string[] = [];

  donnees.forEach((brut, i) => {
    const l = (brut && typeof brut === "object" ? brut : {}) as Record<string, unknown>;
    const signaler = (m: string) => {
      erreurs.push(`Leçon ${i + 1} : ${m}`);
    };
    const classe = propre(l.classe).toUpperCase();
    const matiere = propre(l.matiere).toLowerCase();
    const title = propre(l.lecon);
    const source_url = propre(l.source);
    const level_id = niveauDe.get(classe);
    const subject_id = matiereDe.get(matiere) ?? matiereDe.get(matiereEcole(matiere));

    if (!level_id) return signaler(`classe inconnue « ${classe.slice(0, 30)} ».`);
    if (!subject_id && prive && level_id) return;
    if (!subject_id) return signaler(`matière inconnue « ${matiere.slice(0, 30)} ».`);
    if (title.length < 3 || title.length > 200) return signaler("le titre doit contenir entre 3 et 200 caractères.");
    if (!lienHttps(source_url)) return signaler("le lien du programme officiel (https) est obligatoire.");
    const mots = l.mots_cles ?? [];
    if (!Array.isArray(mots) || mots.length > 40 || mots.some((m) => !propre(m) || propre(m).length > 80))
      return signaler("les mots-clés doivent être une liste de 40 textes courts au maximum.");

    const groupe = `${level_id}|${subject_id}`;
    const cle = `${groupe}|${title.toLowerCase()}`;
    if (vues.has(cle)) return signaler(`« ${title} » est en double.`);
    vues.add(cle);
    const position = (positions.get(groupe) ?? 0) + 1;
    positions.set(groupe, position);
    lecons.push({ level_id, subject_id, position, title, keywords: [...new Set(mots.map(propre))], source_url });
  });
  return erreurs.length ? { ok: false, erreurs } : { ok: true, lecons };
}

export async function telechargerClair(
  fichier: "programmes.json" | "cours.json",
  tailleMax: number,
  appel: typeof fetch = fetch,
): Promise<{ ok: true; texte: string } | { ok: false; erreur: string }> {
  if (clairEstPrive()) {
    const prive = await lireClairPrive(appel);
    if (!prive) return { ok: false, erreur: "Clair privé ne répond pas ou sa clé est refusée. Réessaie plus tard." };
    const texte = JSON.stringify(fichier === "cours.json" ? prive.cours : prive.programmes);
    return texte.length > tailleMax ? { ok: false, erreur: "Le catalogue de Clair est trop volumineux." } : { ok: true, texte };
  }
  try {
    const reponse = await appel(`${SITE}/${fichier}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (reponse.status === 404)
      return { ok: false, erreur: `Le fichier ${fichier} n'est pas encore publié sur Clair.` };
    if (!reponse.ok) return { ok: false, erreur: "Clair ne répond pas correctement. Réessaie plus tard." };
    if (Number(reponse.headers.get("content-length") ?? 0) > tailleMax)
      return { ok: false, erreur: `Le fichier ${fichier} est trop volumineux.` };
    const texte = await reponse.text();
    if (texte.length > tailleMax) return { ok: false, erreur: `Le fichier ${fichier} est trop volumineux.` };
    return { ok: true, texte };
  } catch {
    return { ok: false, erreur: "Clair est injoignable pour le moment. Réessaie plus tard." };
  }
}

export const telechargerProgrammes = (appel: typeof fetch = fetch) =>
  telechargerClair("programmes.json", TAILLE_MAX, appel);
