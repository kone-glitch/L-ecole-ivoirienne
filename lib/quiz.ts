// Quiz : lecture du texte écrit par l'administrateur et bilan d'un résultat. Aucun accès à la base ici.

export type QuestionQuiz = { question: string; choix: string[]; correct: number; explication: string; notion: string };

export type LigneResultat = {
  question: string;
  choix: string[];
  correct: number;
  choisi: number | null;
  explication: string | null;
  notion: string | null;
};

export const QUESTIONS_MAX = 50;

/**
 * Une question par bloc, séparée par une ligne vide :
 * la question, puis « * » devant la bonne réponse, « - » devant les mauvaises,
 * « > » devant l'explication et « # » devant la notion à revoir (facultatifs).
 */
export function lireQuiz(texte: string): { questions: QuestionQuiz[]; erreurs: string[] } {
  const blocs = texte.replace(/\r\n?/g, "\n").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const erreurs: string[] = [];
  const questions = blocs.map((bloc, i) => {
    const q: QuestionQuiz = { question: "", choix: [], correct: -1, explication: "", notion: "" };
    const enonce: string[] = [];
    const explication: string[] = [];
    let bonnes = 0;
    for (const brute of bloc.split("\n")) {
      const ligne = brute.trim();
      const reste = ligne.slice(1).trim();
      if (ligne.startsWith("*") || ligne.startsWith("-")) {
        if (ligne.startsWith("*")) {
          bonnes++;
          q.correct = q.choix.length;
        }
        q.choix.push(reste);
      } else if (ligne.startsWith(">")) explication.push(reste);
      else if (ligne.startsWith("#")) q.notion = reste;
      else if (explication.length) explication.push(ligne);
      else if (q.choix.length) q.choix[q.choix.length - 1] += ` ${ligne}`;
      else enonce.push(ligne);
    }
    q.question = enonce.join("\n");
    q.explication = explication.join("\n");

    const erreur = (message: string) => erreurs.push(`Question ${i + 1} : ${message}`);
    if (!q.question) erreur("il manque le texte de la question.");
    if (q.question.length > 1000) erreur("texte trop long (1 000 caractères maximum).");
    if (q.choix.length < 2 || q.choix.length > 6) erreur("il faut entre 2 et 6 réponses.");
    if (bonnes !== 1) erreur("mets « * » devant une seule bonne réponse.");
    if (q.choix.some((c) => !c || c.length > 300)) erreur("une réponse est vide ou trop longue (300 caractères maximum).");
    if (new Set(q.choix.map((c) => c.toLowerCase())).size !== q.choix.length) erreur("deux réponses sont identiques.");
    if (q.explication.length > 1500) erreur("explication trop longue (1 500 caractères maximum).");
    if (q.notion.length > 120) erreur("notion trop longue (120 caractères maximum).");
    return q;
  });
  if (questions.length === 0) erreurs.push("Écris au moins une question.");
  if (questions.length > QUESTIONS_MAX) erreurs.push(`${QUESTIONS_MAX} questions maximum par quiz.`);
  return { questions, erreurs };
}

/** Retour au texte modifiable. */
export function ecrireQuiz(questions: QuestionQuiz[]): string {
  return questions
    .map((q) =>
      [
        q.question,
        ...q.choix.map((c, i) => `${i === q.correct ? "*" : "-"} ${c}`),
        ...(q.explication ? q.explication.split("\n").map((l) => `> ${l}`) : []),
        ...(q.notion ? [`# ${q.notion}`] : []),
      ].join("\n"),
    )
    .join("\n\n");
}

/** Mélange les réponses, pour que la bonne ne soit pas toujours à la place où elle a été écrite. */
export function melanger(q: QuestionQuiz, hasard: () => number = Math.random): QuestionQuiz {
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

export function appreciation(score: number, total: number): string {
  const part = total ? score / total : 0;
  if (part === 1) return "Parfait, tout est juste !";
  if (part >= 0.7) return "Très bien ! Encore un petit effort sur les points ratés.";
  if (part >= 0.5) return "C’est la moyenne. Revois les points ci-dessous, puis recommence.";
  return "Ne te décourage pas : lis les corrections, revois la leçon et recommence.";
}
