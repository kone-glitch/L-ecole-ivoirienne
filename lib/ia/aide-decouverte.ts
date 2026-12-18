// Aide courte rédigée à l’avance, sans modèle ni accès aux textes payants.
type Aide = { ids: string[]; motif: string; nom: string; texte: string };
// Marqueur interne : seul le serveur peut le produire après lecture des droits réels.
export const MATHS_3E_DECOUVERTE = "maths-3e-decouverte";

const aides: Aide[] = [
  {
    ids: [MATHS_3E_DECOUVERTE],
    motif: "\\b(puissances?|exposants?|racines? carrees?)\\b",
    nom: "Puissances et racines carrées",
    texte: "Quand l’exposant est un entier positif, il indique combien de fois la base apparaît comme facteur : 3³ = 3 × 3 × 3 = 27. Une racine carrée fait le chemin inverse du carré : √49 = 7 parce que 7² = 49 et que la racine carrée est le nombre **positif ou nul**. Attention : résoudre x² = 49 donne deux solutions, 7 et −7, mais √49 vaut seulement 7.",
  },
  {
    "ids": [
      "d18ed2b9-232f-4b99-b514-fbcfc528413f"
    ],
    "motif": "\\b(phrase complexe|phrase simple|propositions?|subordination|coordination|juxtaposition)\\b",
    "nom": "Les propositions dans une phrase",
    "texte": "Commence par entourer les verbes conjugués. « Le ciel s’éclaircit et les enfants reprennent le jeu » en a deux : *s’éclaircit* et *reprennent*. Il y a donc deux propositions. Le mot *et* les relie par coordination. Avec « parce que le ciel s’éclaircit », la proposition introduite par *parce que* dépendrait de l’autre et en donnerait la cause. À toi : quel mot relie les deux idées dans une phrase de ton cours ?"
  },
  {
    "ids": [
      "e071998c-1bfd-4208-8dd7-c9f3a9e4ee81"
    ],
    "motif": "\\b(focalisation|narrateur|auteur|oeuvre narrative|oeuvre integrale|point de vue)\\b",
    "nom": "Le narrateur et le point de vue",
    "texte": "L’auteur écrit le livre ; le narrateur raconte l’histoire. Pour repérer la focalisation, demande-toi : **qu’est-ce que le texte me laisse savoir ?** Dans « Aïcha crut entendre un pas et se demanda qui arrivait », on suit les perceptions et les pensées d’Aïcha : c’est une focalisation interne dans ce passage, même si le récit dit *elle*. Pour analyser une œuvre entière, compare ensuite des passages éloignés plutôt que de conclure à partir d’une seule scène."
  },
  {
    "ids": [
      "b941dcef-20c9-44f1-807b-4667f6c8b33a"
    ],
    "motif": "\\b(kontakte|datif|rendez[ -]vous en allemand|am et um|mit et le datif)\\b",
    "nom": "Proposer un rendez-vous en allemand",
    "texte": "Retiens trois repères : **am** pour le jour (*am Donnerstag*, jeudi), **um** pour l’heure (*um 16 Uhr*, à 16 h) et **mit + datif** pour dire avec qui (*mit meinem Cousin*, avec mon cousin). Exemple : « Treffen wir uns am Donnerstag um 16 Uhr? » signifie « On se retrouve jeudi à 16 h ? ». Pour préciser le lieu, tu peux ajouter « vor der Schule » : devant l’école."
  },
  {
    "ids": [
      "60f5efd1-5d80-4228-ad85-2ee8cf2aa7c1"
    ],
    "motif": "\\b(used to|lifestyle|moving with the times|habitudes en anglais)\\b",
    "nom": "Used to, be used to et get used to",
    "texte": "**Used to + verbe** décrit une ancienne habitude : « I used to take the bus » (avant, je prenais le bus). **Be used to + nom ou -ing** dit qu’on y est déjà habitué : « I am used to taking the bus ». **Get used to + nom ou -ing** décrit l’adaptation : « I am getting used to taking the bus ». Demande-toi d’abord : c’était avant, c’est déjà habituel, ou je m’y habitue encore ?"
  },
  {
    "ids": [
      "770c84a4-0ec9-4281-bdc6-cf4e01ab35bb",
      "6e45e199-a778-4cf0-bdb4-cc4f67870c61",
      "e2899a10-f14c-487e-9f8a-dc926e04d923",
      "c167d61d-9199-4fbe-aed8-da36f056ece2",
      "41facfa2-45de-4497-ad2a-ff4037453772",
      "a31f04b3-91dd-4344-a3d2-5a02c2055e49"
    ],
    "motif": "\\b(limites?|continuite|asymptote|tvi|valeurs intermediaires)\\b",
    "nom": "Limites et continuité",
    "texte": "Une limite décrit ce que devient une expression **quand x se rapproche** d’une valeur. Elle ne donne pas forcément la valeur de la fonction en ce point. Exemple : pour x ≠ 2, $(x^2-4)/(x-2)=x+2$. La limite quand x tend vers 2 vaut donc 4, même si le quotient n’est pas défini en 2. Pour vérifier la continuité en 2, compare la limite avec la valeur définie au point. Si tu as un quotient, commence par vérifier le dénominateur."
  },
  {
    "ids": [
      "8731fa29-6b95-47e5-949c-c94a8eb84312"
    ],
    "motif": "\\b(nombres? complexes?|conjugue|module d un complexe|partie imaginaire)\\b",
    "nom": "Nombres complexes",
    "texte": "Écris d’abord le nombre sous la forme $a+bi$, avec $i^2=-1$. Pour $z=2-3i$, la partie réelle vaut 2 et la partie imaginaire vaut −3. Le conjugué garde le réel et inverse le signe de l’imaginaire : $\\bar z=2+3i$. Le module, lui, mesure la distance à l’origine : $|z|=\\sqrt{2^2+(-3)^2}=\\sqrt{13}$. Ces trois opérations ne demandent pas la même chose."
  },
  {
    "ids": [
      "920eadf0-fa1a-4f25-ac92-f1640e20c67f"
    ],
    "motif": "\\b(second degre|discriminant|trinome|racine double)\\b",
    "nom": "Équations et inéquations du second degré",
    "texte": "Ramène l’expression à $ax^2+bx+c$ avec $a\\ne0$, puis calcule $\\Delta=b^2-4ac$. Exemple avec $x^2-3x+2$ : $\\Delta=9-8=1$. Le trinôme se factorise en $(x-1)(x-2)$, donc ses racines sont 1 et 2. Comme $a$ est positif, il est négatif entre 1 et 2 et positif à l’extérieur. Pour une inéquation, vérifie à la fin si le signe demandé inclut les racines."
  },
  {
    "ids": [
      "5003276f-37b1-4fd2-a68d-93d7c1c9a942"
    ],
    "motif": "\\b(interets? simples?|escompte|valeur actuelle|valeur acquise)\\b",
    "nom": "Intérêts simples et escompte",
    "texte": "Pour un intérêt simple, multiplie le capital par le taux en décimal et la durée exprimée en années. Exemple : 50 000 FCFA placés trois mois à 8 % l’an produisent $50\\,000\\times0{,}08\\times3/12=1\\,000$ FCFA. On ajoute l’intérêt au capital pour trouver la valeur acquise. À l’inverse, pour l’escompte commercial, on **soustrait** l’escompte du nominal pour obtenir la valeur actuelle hors frais."
  },
  {
    "ids": [
      "d683d18b-dcc0-4374-89de-b1286a72596e",
      "a31fbc14-dbdd-456c-8ff2-f2ce0bc5aecc",
      "0dc2ad88-bfa3-49a9-ae40-b247abacf3bd"
    ],
    "motif": "\\b(resume[r]? (d un |un |du )?texte|texte argumentatif|resume argumentatif|theme et (la )?these)\\b",
    "nom": "Résumer un texte argumentatif",
    "texte": "Distingue le **thème**, le sujet abordé, et la **thèse**, l’idée que l’auteur défend. Si le texte soutient que le travail en groupe aide à progresser *à condition que chacun participe*, garde cette condition dans le résumé. Supprime les exemples secondaires, conserve l’ordre des arguments et reformule avec tes mots, sans ajouter ton avis. Relis : retrouve-t-on l’idée défendue et sa nuance ?"
  }
];

function normaliser(texte: string): string {
  return texte.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()
    .replace(/œ/g,"oe").replace(/[’']/g," ").replace(/\s+/g," ").trim();
}

function notionDemandee(question: string): Aide | null {
  const demande = normaliser(question);
  if (question.trim().length < 3 || question.length > 220 ||
      /\b(corriges?|quiz|examens?|sujet note|controle note|reponses? exactes?|bonne reponse|prix|abonnement|solde|tokens?|quota|mot de passe|cle secrete)\b/u.test(demande)) return null;

  // Accueillir une question explicite ou le seul nom d'une notion, sans deviner une intention.
  if (demande.split(" ").length > 3 &&
      !/\b(explique(?:r|s)?|c est quoi|est ce que|comment|comprendre|aide(?:r)?|difference|reviser|exemple|definition|signifie|qu est ce|quels?|quelles?)\b/u.test(demande)) return null;
  const selection = aides.filter((a) => new RegExp(a.motif, "u").test(demande));
  return selection.length === 1 ? selection[0] : null;
}

export function aUneNotionDecouverte(question: string): boolean {
  return notionDemandee(question) !== null;
}

export function reponseDecouverte(question: string, idsCoursAutorises: readonly string[]) {
  const aide = notionDemandee(question);
  if (!aide) return null;
  const id = aide.ids.find((id) => idsCoursAutorises.includes(id));
  if (!id) return null;
  const { nom, texte } = aide;
  return {id,nom,texte:`${texte}\n\nCette explication vient de l’aide de cours de ta bibliothèque.`};
}
