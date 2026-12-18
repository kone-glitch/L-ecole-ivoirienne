// Quiz : lecture du texte écrit par l'administrateur et bilan d'un résultat. Aucun accès à la base ici.

export type QuestionQuiz = {
  question: string;
  choix: string[];
  correct: number;
  explication: string;
  notion: string;
  /** Examens : points de la question et exercice (titre, puis énoncé commun). */
  points?: number;
  exercice?: string;
  variantes?: string[];
};

export type LigneResultat = {
  question: string;
  choix: string[];
  correct: number;
  choisi: number | null;
  explication: string | null;
  notion: string | null;
  points?: number;
  exercice?: string | null;
  ecrite?: boolean;
  reponse_saisie?: string | null;
};

export const QUESTIONS_MAX = 50;
/** Un quiz trop court ne mesure rien : 5 questions au moins. */
export const QUESTIONS_MIN = 5;

/**
 * Une question par bloc, séparée par une ligne vide :
 * la question, puis « * » devant la bonne réponse, « - » devant les mauvaises,
 * « > » devant l'explication, « # » devant la notion à revoir et « + » devant les points (facultatifs).
 * Un bloc qui commence par « = » ouvre un exercice : son énoncé vaut pour les questions qui suivent.
 */
export function lireQuiz(texte: string, minimum = 1): { questions: QuestionQuiz[]; erreurs: string[] } {
  const blocs = texte.replace(/\r\n?/g, "\n").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const erreurs: string[] = [];
  let exercice: string | undefined;
  let vide = false;
  const questions: QuestionQuiz[] = [];
  for (const bloc of blocs) {
    if (bloc.startsWith("=")) {
      if (vide) erreurs.push(`« ${exercice!.split("\n")[0]} » n’a aucune question.`);
      exercice = bloc.slice(1).trim();
      vide = true;
      if (!exercice) erreurs.push("Un exercice n’a pas de titre après « = ».");
      if (exercice.length > 4000) erreurs.push("L’énoncé d’un exercice est trop long (4 000 caractères maximum).");
      continue;
    }
    vide = false;
    const i = questions.length;
    const q: QuestionQuiz = { question: "", choix: [], correct: -1, explication: "", notion: "" };
    const enonce: string[] = [];
    const explication: string[] = [];
    let bonnes = 0;
    for (const brute of bloc.split("\n")) {
      const ligne = brute.trim();
      const reste = ligne.slice(1).trim();
      if (ligne.startsWith("~")) (q.variantes ??= []).push(reste);
      else if (ligne.startsWith("*") || ligne.startsWith("-")) {
        if (ligne.startsWith("*")) {
          bonnes++;
          q.correct = q.choix.length;
        }
        q.choix.push(reste);
      } else if (ligne.startsWith(">")) explication.push(reste);
      else if (ligne.startsWith("#")) q.notion = reste;
      else if ((q.choix.length || q.variantes?.length) && /^\+\s*\d+([.,]\d+)?$/.test(ligne)) q.points = Number(reste.replace(",", "."));
      else if (explication.length) explication.push(ligne);
      else if (q.choix.length) q.choix[q.choix.length - 1] += ` ${ligne}`;
      else enonce.push(ligne);
    }
    q.question = enonce.join("\n");
    q.explication = explication.join("\n");

    const erreur = (message: string) => erreurs.push(`Question ${i + 1} : ${message}`);
    if (!q.question) erreur("il manque le texte de la question.");
    if (q.question.length > 1000) erreur("texte trop long (1 000 caractères maximum).");
    if (q.variantes?.length) {
      if (q.choix.length) erreur("ne mélange pas les choix QCM et les réponses écrites dans une même question.");
      if (q.variantes.length > 10 || q.variantes.some((v) => !v || v.length > 300)) erreur("saisis de 1 à 10 réponses courtes valides après « ~ ».");
    } else {
      if (q.choix.length < 2 || q.choix.length > 6) erreur("il faut entre 2 et 6 réponses.");
      if (bonnes !== 1) erreur("mets « * » devant une seule bonne réponse.");
    }
    if (q.choix.some((c) => !c || c.length > 300)) erreur("une réponse est vide ou trop longue (300 caractères maximum).");
    if (new Set(q.choix.map((c) => c.toLowerCase())).size !== q.choix.length) erreur("deux réponses sont identiques.");
    if (q.explication.length > 1500) erreur("explication trop longue (1 500 caractères maximum).");
    if (q.notion.length > 120) erreur("notion trop longue (120 caractères maximum).");
    if (q.points !== undefined && (q.points < 0.25 || q.points > 20)) erreur("les points vont de 0,25 à 20.");
    if (exercice) q.exercice = exercice;
    questions.push(q);
  }
  if (vide) erreurs.push(`« ${exercice!.split("\n")[0]} » n’a aucune question.`);
  if (questions.length === 0) erreurs.push("Écris au moins une question.");
  else if (questions.length < minimum) erreurs.push(`Un quiz doit avoir au moins ${minimum} questions.`);
  if (questions.length > QUESTIONS_MAX) erreurs.push(`${QUESTIONS_MAX} questions maximum par quiz.`);
  return { questions, erreurs };
}

/** Retour au texte modifiable. */
export function ecrireQuiz(questions: QuestionQuiz[]): string {
  let exercice: string | undefined;
  return questions
    .map((q) => {
      const entete = q.exercice && q.exercice !== exercice ? `= ${q.exercice}\n\n` : "";
      exercice = q.exercice;
      return entete + [
        q.question,
        ...(q.variantes?.length ? q.variantes.map((v) => `~ ${v}`) : q.choix.map((c, i) => `${i === q.correct ? "*" : "-"} ${c}`)),
        ...(q.explication ? q.explication.split("\n").map((l) => `> ${l}`) : []),
        ...(q.notion ? [`# ${q.notion}`] : []),
        ...(q.points === undefined ? [] : [`+ ${String(q.points).replace(".", ",")}`]),
      ].join("\n");
    })
    .join("\n\n");
}

/** Mélange les réponses, pour que la bonne ne soit pas toujours à la place où elle a été écrite. */
export function melanger(q: QuestionQuiz, hasard: () => number = Math.random): QuestionQuiz {
  if (q.variantes?.length) return q;
  const ordre = q.choix.map((_, i) => i);
  for (let i = ordre.length - 1; i > 0; i--) {
    const j = Math.floor(hasard() * (i + 1));
    [ordre[i], ordre[j]] = [ordre[j], ordre[i]];
  }
  return { ...q, choix: ordre.map((i) => q.choix[i]), correct: ordre.indexOf(q.correct) };
}

/** Notions où l'élève s'est trompé, de la plus ratée à la moins ratée. */
export function notionsARevoir(detail: LigneResultat[]): string[] {
  const erreurs = new Map<string, number>();
  for (const l of detail) if (l.notion && l.choisi !== l.correct) erreurs.set(l.notion, (erreurs.get(l.notion) ?? 0) + 1);
  return [...erreurs].sort((a, b) => b[1] - a[1]).map(([notion]) => notion);
}

const NUMERO = "(?:\\d+(?!\\d|\\s*(?:h\\d*|heures?|mn|min|minutes?|jours?|semaines?|fois|questions?|exercices?|points?|pages?)\\b)|(?:[ivx]+|une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)\\b(?!\\s*(?:heures?|minutes?|jours?|semaines?|fois)\\b))";
const RANG = "(?:\\d+\\s*(?:ere|er|re|eme|e)|premiere?s?|seconde?s?|derniere?s?|(?:deux|trois|quatr|cinqu|six|sept|huit|neuv|dix)ieme)";
const LECON_CITEE = [
  // « leçon 1 à 3 », « leçons n° 2 et 4 », « chap. 3 », « leçons de 1 à 5 »
  new RegExp(`\\b(?:lecon|chapitre|chap)(?:s|\\(s\\))?\\b\\.?[\\s:#(_-]*(?:n\\s*[°ºo]s?\\.?\\s*|numeros?\\s+)?(?:de\\s+)?(?:la\\s+|le\\s+)?${NUMERO}`),
  /\b(?:lecon|chapitre)_?\d/,
  // « première leçon », « 2e chapitre »
  new RegExp(`\\b${RANG}\\s+(?:lecon|chapitre)s?\\b`),
  // « Leçon : Thalès », « la leçon sur Thalès », mais pas « apprenez vos leçons : l’examen approche »
  /(?<!\b(?:mes|tes|ses|nos|vos|leurs)\s)\b(?:lecon|chapitre)s?\s*[:«]/,
  /\b(?:lecon|chapitre)\s+sur\b/,
];

/** Vrai si un titre ou un communiqué d'examen dit quelles leçons réviser : l'élève ne doit pas le savoir. */
export function citeLecon(texte: string): boolean {
  const simple = texte.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return LECON_CITEE.some((motif) => motif.test(simple));
}

export function appreciation(score: number, total: number): string {
  const part = total ? score / total : 0;
  if (part === 1) return "Parfait, tout est juste !";
  if (part >= 0.7) return "Très bien ! Encore un petit effort sur les points ratés.";
  if (part >= 0.5) return "Tu as la moyenne. Revois les points ci-dessous pour aller plus loin.";
  return "Ne te décourage pas : lis les corrections, puis revois la leçon.";
}
