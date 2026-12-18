// Les phrases entièrement relationnelles ne passent pas au filtre d'une leçon.
export const TUTEURS_SCOLAIRES = {athena:"ATHENA",newton:"NEWTON",sofia:"SOFIA",hermes:"HERMES",nova:"NOVA",orion:"ORION"} as const;
export type IdTuteurScolaire = keyof typeof TUTEURS_SCOLAIRES;
export function estTuteurScolaire(agentId: string): agentId is IdTuteurScolaire {
  return Object.prototype.hasOwnProperty.call(TUTEURS_SCOLAIRES, agentId);
}

type Regle = { motif: RegExp; texte: string; premierMessage?: boolean };
const versionSalut = "(?:salut|bonjour|bonsoir|coucou|hello|hey|slt|bjr|bsr|yo|cc)";
const nom = "(?:athena|newton|sofia|hermes|nova|orion)";
const accueil = "(?:" + versionSalut + " )?(?:" + nom + " )?";
const temps = "(?: aujourd hui| ce matin| ce soir)?";
const nouvelles = "(?:comment (?:tu vas|vas tu|ca va|allez vous|vous allez)|(?:tu|vous) (?:vas|allez) bien|(?:et )?toi(?: ca va)?|ca (?:va|dit quoi)|tu te portes bien)";
const regle = (motif: string, texte: string): Regle => ({ motif: new RegExp("^" + accueil + "(?:" + motif + ")$"), texte });
const presentation = "Je suis {tuteur}, ton tuteur à L’École Ivoirienne. Je peux t’expliquer un cours, t’aider sur un exercice ou organiser tes révisions.";
const regles: Regle[] = [
  regle("(?:(?:moi )?ca va bien|je vais (?:tres )?bien|tres bien merci|ca va merci|oui ca va|bien merci)(?: et toi)?|bien et toi", "Tant mieux ! Tu veux qu’on regarde quelque chose ensemble ?"),
  regle("(?:ca va pas trop|ca ne va pas trop|pas trop bien|pas terrible aujourd hui|je suis un peu fatigue|je suis un peu fatiguee|je suis fatigue|je suis fatiguee|je suis triste)" + temps, "Désolé que ta journée soit difficile. Tu peux en parler à quelqu’un de confiance. Si tu veux travailler, on peut commencer doucement, par un seul point."),
  regle("(?:j ai (?:un peu )?peur de (?:rater|mon devoir|mon examen|l examen)|je stresse pour (?:mon devoir|mon examen|l examen)|je suis stresse(?:e)? pour (?:mon devoir|mon examen|l examen))", "C’est normal d’avoir un peu le trac. On peut préparer le devoir par petites étapes. Quelle matière veux-tu revoir en premier ?"),
  regle("(?:je suis content(?:e)?|j ai reussi (?:mon devoir|mon examen)|j ai eu une bonne note)" + temps, "Ça fait plaisir à lire ! Qu’est-ce qui t’a le plus aidé à réussir ?"),
  { motif: new RegExp("^" + versionSalut + " (?:" + nom + " )?" + nouvelles + temps + "(?: merci)?$"), texte: "Salut ! Ça va, merci. Et toi ?" },
  regle(nouvelles + temps + "(?: merci)?", "Ça va, merci ! Et toi ?"),
  { motif: new RegExp("^(?:bonsoir|bsr)(?: " + nom + ")?$"), texte: "Bonsoir ! Je suis ton tuteur. Pose-moi une question sur ton cours quand tu veux." },
  { motif: new RegExp("^" + versionSalut + "(?: " + nom + ")?$"), texte: "Salut ! Je suis ton tuteur. Pose-moi une question sur ton cours quand tu veux." },
  regle("(?:merci(?: beaucoup| bien)?(?: " + nom + "| pour ton aide| pour ta reponse| pour ton explication)?|grand merci|je te remercie)", "Avec plaisir !"),
  regle("(?:pardon|excuse moi|desole|desolee)", "Pas de souci. Prends ton temps."),
  regle("(?:tu es qui|qui es tu|tu t appelles comment|comment tu t appelles|comment t appelles tu|c est quoi ton nom|quel est ton nom|tu peux m aider a quoi|comment peux tu m aider|que peux tu faire|tu sers a quoi)", presentation),
  regle("(?:comment (?:bien )?reviser|comment organiser mes revisions|par ou commencer mes revisions|comment je peux mieux reviser)", "Commence par un chapitre précis. Ferme ton cahier et note ce dont tu te souviens, puis rouvre-le pour vérifier. Dis-moi la matière et le temps dont tu disposes si tu veux un petit plan."),
  regle("(?:au revoir|a bientot|bonne journee|bonne soiree|bonne nuit)(?: " + nom + ")?", "À bientôt, et bon courage pour tes cours !"),
  // Les questions disciplinaires restent dans le parcours scolaire.
  regle("(?:ou (?:sont|se trouvent) (?:mes|les) (?:cours|lecons)|(?:ou|comment) (?:je peux )?(?:trouver|voir|consulter|ouvrir) (?:mes|les) (?:cours|lecons)|comment acceder a (?:mes|aux|les) (?:cours|lecons))", "Depuis l’accueil élève, ouvre le menu puis Bibliothèque. Choisis la matière : tu y verras les ressources disponibles pour ta classe et ton offre."),
  regle("(?:ou (?:sont|se trouvent) (?:mes|les) exercices|(?:ou|comment) (?:je peux )?(?:trouver|voir|ouvrir|faire) (?:mes|les) exercices)", "Dans la barre du bas, touche Exercices. Choisis ensuite ta matière pour retrouver les exercices disponibles sur ton compte."),
  regle("(?:ou (?:sont|se trouvent) (?:mes|les) quiz|(?:ou|comment) (?:je peux )?(?:trouver|voir|ouvrir|faire|lancer) (?:mes|les|un) quiz)", "Ouvre le menu de l’espace élève, puis Quiz si cette rubrique est affichée. Les quiz disponibles dépendent de ta classe et de ce qui a été publié."),
  regle("(?:ou (?:sont|se trouvent) mes (?:notes|resultats)|(?:ou|comment) (?:je peux )?(?:voir|trouver|consulter|suivre) (?:mes (?:notes|resultats)|ma progression))", "Dans le menu de l’espace élève, ouvre Carnet de notes pour retrouver tes résultats enregistrés."),
  regle("(?:ou (?:est|se trouve) mon emploi du temps|(?:ou|comment) (?:je peux )?(?:voir|trouver|consulter) mon emploi du temps)", "Dans le menu de l’espace élève, ouvre Emploi du temps pour voir les séances prévues pour ta classe."),
  regle("comment (?:bien )?(?:apprendre|memoriser) une lecon", "Lis une partie de la leçon, ferme ton cahier puis explique-la avec tes mots. Vérifie ce que tu as oublié et termine par un exercice court."),
  { motif: /^(?:ok|d accord|est ce que tu peux m aider|tu peux m aider|j ai besoin d aide|je ne comprends pas)$/, texte: "Bien sûr. Dis-moi le point que tu veux revoir et on commence ensemble.", premierMessage: true },
];

function signer(texte: string, agent: IdTuteurScolaire): string {
  return texte.replace("{tuteur}", TUTEURS_SCOLAIRES[agent]);
}

export function reponseCourtoise(message: string, conversationActive = false, agent: IdTuteurScolaire = "athena"): string | null {
  if (message.length > 600) return null;
  const texte = message.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[!?.,;:…'’\-–—\s]+/gu, " ").replace(/[😊🙂👋🙏👍]/gu, " ").replace(/ +/g, " ").trim();
  const correspondance = regles.find(r => (!r.premierMessage || !conversationActive) && r.motif.test(texte));
  return correspondance ? signer(correspondance.texte, agent) : null;
}

const REPONSES_COURTOISES = new Set(regles.flatMap(r =>
  (Object.keys(TUTEURS_SCOLAIRES) as IdTuteurScolaire[]).map(agent => signer(r.texte, agent))));

export function estReponseCourtoise(texte: unknown): texte is string {
  return typeof texte === "string" && REPONSES_COURTOISES.has(texte);
}

// Estimation affichable, pas une mesure du fournisseur : un jeton pour quatre caractères par texte.
export function tokensCourtoisieEstimes(question: string, reponse: string): number {
  const estimer = (texte: string) => Math.max(1, Math.ceil(Array.from(texte).length / 4));
  return estimer(question) + estimer(reponse);
}
