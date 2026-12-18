// Seulement les messages entièrement amicaux : toute demande mixte reste contrôlée.
const SALUT = "(?:salut|bonjour|bonsoir|coucou|hello|hey|slt|bjr|bsr|yo|cc)";
const NOUVELLES = "(?:comment (?:tu vas|vas tu|ca va|allez vous|vous allez)|(?:tu|vous) (?:vas|allez) bien|(?:et )?toi(?: ca va)?|ca (?:va|dit quoi)|tu te portes bien)";
const DEBUT = new RegExp("^(?:" + SALUT + " )?(?:athena )?" + NOUVELLES + "(?: merci)?$");
const BONJOUR = new RegExp("^" + SALUT + "(?: athena)?$");
const MERCI = /^(?:merci(?: beaucoup| bien)?(?: athena| pour ton aide| pour ta reponse| pour ton explication)?|grand merci|je te remercie)$/;
const PRESENTATION = /^(?:(?:salut|bonjour) )?(?:tu es qui|qui es tu|tu t appelles comment|comment tu t appelles|comment t appelles tu|c est quoi ton nom|quel est ton nom|tu peux m aider a quoi|comment peux tu m aider|que peux tu faire|tu sers a quoi)$/;

export function reponseCourtoise(message: string, conversationActive = false): string | null {
  const texte = message.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[!?.,;:…'’\-–—\s]+/gu, " ").replace(/[😊🙂👋🙏👍]/gu, "").replace(/ +/g, " ").trim();
  if (/^(?:(?:moi )?ca va bien|je vais bien|tres bien merci|ca va merci)(?: et toi)?$/.test(texte))
    return "Tant mieux ! Je suis là si tu veux revoir un point de ton cours.";
  if (DEBUT.test(texte))
    return /^(?:salut|bonjour|bonsoir|coucou|hello|hey|slt|bjr|bsr|yo|cc) /.test(texte)
      ? "Salut ! Ça va, merci. Et toi ?" : "Ça va, merci ! Et toi ?";
  if (BONJOUR.test(texte)) return /^(?:bonsoir|bsr)/.test(texte)
    ? "Bonsoir ! Je suis ton tuteur. Pose-moi une question sur ton cours quand tu veux."
    : "Salut ! Je suis ton tuteur. Pose-moi une question sur ton cours quand tu veux.";
  if (MERCI.test(texte)) return "Avec plaisir !";
  if (PRESENTATION.test(texte)) return "Je suis ATHENA, ton tuteur. Je peux t’expliquer un cours, t’aider sur un exercice ou te préparer à un devoir, à ton niveau.";
  if (/^(?:au revoir|a bientot|bonne journee|bonne soiree|bonne nuit)(?: athena)?$/.test(texte)) return "À bientôt, et bon courage pour tes cours !";
  if (!conversationActive && texte === "ok") return "D’accord ! Pose-moi une question sur ton cours quand tu veux.";
  return null;
}

const REPONSES_COURTOISES = new Set([
  "je vais bien", "salut comment tu vas", "comment tu vas", "salut", "bonsoir",
  "merci", "tu es qui", "au revoir", "ok",
].map(message => reponseCourtoise(message)));

export function estReponseCourtoise(texte: unknown): texte is string {
  return typeof texte === "string" && REPONSES_COURTOISES.has(texte);
}

// Estimation affichable, pas une mesure du fournisseur : un jeton pour quatre caractères par texte.
export function tokensCourtoisieEstimes(question: string, reponse: string): number {
  const estimer = (texte: string) => Math.max(1, Math.ceil(Array.from(texte).length / 4));
  return estimer(question) + estimer(reponse);
}
