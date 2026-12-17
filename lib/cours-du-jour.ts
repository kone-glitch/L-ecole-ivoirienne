// Cours du jour : choix de la leçon, consigne du tuteur et mémoire de l'emploi du temps. Sans accès à la base.

export const DEMANDE_COURS = "Donne-moi le cours d’aujourd’hui.";
const TITRE_MAX = 160;
/** Titres déjà faits rappelés à l'IA quand elle choisit elle-même la leçon. */
const FAITS_MAX = 40;

export type Lecon = { titre: string | null; source: "reprise" | "programme" | "libre" };
export type SeancePassee = { titre: string | null; etat: string };

const cle = (titre: string) => titre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const dateLongue = (jour: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${jour}T12:00:00Z`));
/** Titre gardé quand l'IA n'a pas annoncé sa leçon. Il ne dit pas ce qui a été vu. */
export const titreRepli = (matiere: string, jour: string) => `Cours du ${dateLongue(jour)} : ${matiere}`.slice(0, TITRE_MAX);
const estRepli = (titre: string) => /^Cours du \d/.test(titre);
/** Leçon vraiment connue, ou null. */
export const leconConnue = (titre: string | null) => (titre && !estRepli(titre) ? titre : null);

const TITRE_LECON = /^[\s#*]*le[çc]on(?:\s+du\s+jour|\s+(?:n°\s*)?\d+)?[\s*]*[:–-]\s*(.+)$/im;

export function nettoyerTitre(brut: string): string | null {
  const titre = brut.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[*_`$#<>[\]]/g, "").replace(/\s+/g, " ").trim().slice(0, TITRE_MAX).trim();
  return titre.replace(/[^\p{L}\p{N}]/gu, "").length >= 2 ? titre : null;
}

/** « ## Leçon : Les fractions » au début de la réponse. */
export function lireTitre(reponse: string): string | null {
  const trouve = TITRE_LECON.exec(reponse.slice(0, 800));
  return trouve ? nettoyerTitre(trouve[1]) : null;
}

/** Titres des leçons finies, sans doublon, de la plus récente à la plus ancienne. */
export function titresFaits(passees: SeancePassee[]): string[] {
  const vus = new Map<string, string>();
  for (const s of passees) if (s.etat === "faite" && s.titre && !estRepli(s.titre) && !vus.has(cle(s.titre))) vus.set(cle(s.titre), s.titre);
  return [...vus.values()];
}

/**
 * Leçon du jour : celle restée en cours, sinon la suivante du programme validé, sinon au choix de l'IA.
 * `passees` : séances de la même matière, de la plus récente à la plus ancienne. `programme` : titres validés, dans l'ordre.
 */
export function choisirLecon(passees: SeancePassee[], programme: string[]): Lecon {
  const faits = new Set(titresFaits(passees).map(cle));
  const enCours = passees.find((s) => s.etat === "commencee" && s.titre && !estRepli(s.titre) && !faits.has(cle(s.titre)));
  if (enCours?.titre) return { titre: enCours.titre, source: "reprise" };
  const suivante = programme.find((titre) => !faits.has(cle(titre.slice(0, 160))));
  return suivante ? { titre: suivante, source: "programme" } : { titre: null, source: "libre" };
}

/** Titres des parties déjà écrites dans la conversation : la suite ne les répète pas. */
export const partiesDonnees = (reponses: string[]) =>
  [...new Set(reponses.flatMap((r) => [...r.matchAll(/^#{1,3}\s+(.+)$/gm)].map((m) => m[1].trim().slice(0, 100))))].slice(0, 30);

const MOTS_REPONSE = { gratuit: 150, standard: 400, premium: 700 } as const;

/** Remplace la limite de longueur de l'offre, qui couperait le cours. */
export function consigneCours(c: {
  matiere: string;
  lecon: Lecon;
  faits: string[];
  /** Vrai pour le premier message du cours, faux pour la suite et les questions. */
  debut: boolean;
  /** Vrai si la leçon écrite a déjà été donnée en entier. */
  ecrite?: boolean;
  parties: string[];
  offre: keyof typeof MOTS_REPONSE;
}): string {
  const plan =
    "objectif, rappel utile, définitions, explication progressive, méthode, exemples résolus étape par étape, erreurs fréquentes, résumé à retenir, puis exercices d'entraînement sans leur solution";
  const longueur =
    "- Le cours est complet : aucune limite de mots de ces règles ne doit le raccourcir. Un message fait 900 mots au maximum. Si le cours est plus long, finis la partie en cours, ne commence pas la suivante, et termine en invitant l'élève à écrire « continue ».";
  if (!c.debut && c.ecrite)
    return [
      `COURS DU JOUR. L'élève vient de recevoir en entier sa leçon écrite de ${c.matiere}${c.lecon.titre ? ` : « ${c.lecon.titre} »` : ""}. Elle est dans la conversation et dans les documents de référence.`,
      "- Réponds à partir de cette leçon, avec ses mots et ses notations. Ne la recopie pas et ne la contredis pas.",
      "- Si l'élève écrit « continue », dis que la leçon est complète et propose-lui un court exercice d'entraînement sur elle.",
      `- Réponds en ${MOTS_REPONSE[c.offre]} mots au maximum.`,
    ].join("\n");
  if (!c.debut)
    return [
      `COURS DU JOUR. Tu donnes à l'élève son cours de ${c.matiere}${c.lecon.titre ? ` : « ${c.lecon.titre} »` : ""}. La conversation porte sur ce cours.`,
      `- Plan du cours : ${plan}.`,
      ...(c.parties.length ? [`- Titres déjà écrits : ${c.parties.join(" ; ")}.`] : []),
      "- Si l'élève écrit « continue », reprends exactement où le cours s'est arrêté, même s'il a posé des questions entre-temps. Ne répète aucune partie déjà donnée. Quand tout est donné, dis que le cours est fini et invite-le à poser ses questions.",
      longueur,
      `- S'il pose une question, réponds à partir de ce cours, en ${MOTS_REPONSE[c.offre]} mots au maximum, puis dis en une phrase s'il reste une suite au cours.`,
    ].join("\n");

  const choix =
    c.lecon.source === "reprise"
      ? [`- Leçon imposée : « ${c.lecon.titre} ». L'élève l'a déjà commencée sans la finir : redonne-la en entier, sans lui en faire le reproche.`]
      : c.lecon.source === "programme"
        ? [`- Leçon imposée : « ${c.lecon.titre} ». C'est la suivante dans le programme de sa classe.`]
        : [
            `- Choisis toi-même la leçon : la suivante du programme officiel ivoirien de ${c.matiere} pour sa classe, dans l'ordre habituel de l'année.`,
            c.faits.length
              ? `- Leçons déjà faites, de la plus récente à la plus ancienne, à ne pas refaire : ${c.faits.slice(0, FAITS_MAX).join(" ; ")}. Si tout le programme est fait, choisis une révision utile.`
              : "- L'élève n'a encore fait aucune leçon ici : commence par la première du programme.",
            "- Si un document de référence traite d'une autre leçon que celle qui vient dans l'ordre, ne t'en sers pas.",
          ];
  return [
    `COURS DU JOUR. C'est l'heure du cours de ${c.matiere} de l'élève. Donne-lui maintenant le cours complet, sans lui demander de choisir.`,
    ...choix,
    `- La toute première ligne est exactement : ## Leçon : ${c.lecon.titre ?? "titre de la leçon"}`,
    `- Donne ensuite, dans cet ordre et avec un titre (## Titre) pour chaque partie : ${plan}.`,
    longueur,
    "- Quand le cours est entièrement donné, termine en invitant l'élève à poser ses questions.",
  ].join("\n");
}

const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
/** « 18:30:00 » devient « 18 h 30 ». */
const enHeure = (h: string) => `${Number(h.slice(0, 2))} h${h.slice(3, 5) === "00" ? "" : ` ${h.slice(3, 5)}`}`;

export type Creneau = { jour: number; heure: string; matiere: string };
export type SeanceDuJour = { heure: string; matiere: string; etat: string; titre: string | null };

/** Ce que le tuteur sait de l'emploi du temps. `rappeler` est faux pendant un cours : le rappel finirait dans le fichier du cours. */
export function infoEmploi(e: { creneaux: Creneau[]; seances: SeanceDuJour[]; maintenant: Date; rappeler: boolean }): string {
  if (!e.creneaux.length) return "";
  const heure = e.maintenant.toISOString().slice(11, 16);
  const tries = [...e.creneaux].sort((a, b) => a.jour - b.jour || a.heure.localeCompare(b.heure));
  const seances = [...e.seances].sort((a, b) => a.heure.localeCompare(b.heure));
  const enRetard = seances.filter((s) => s.etat !== "faite" && s.heure.slice(0, 5) <= heure);
  const etat = (s: SeanceDuJour) =>
    s.etat === "faite" ? "fait" : s.etat === "commencee" ? "commencé, pas fini" : s.heure.slice(0, 5) <= heure ? "pas encore fait, l'heure est passée" : "à venir";
  return [
    `EMPLOI DU TEMPS DE L'ÉLÈVE (il est ${enHeure(heure)}, ${JOURS[(e.maintenant.getUTCDay() + 6) % 7]}, heure d'Abidjan)`,
    `- Cours de la semaine : ${tries.map((c) => `${JOURS[c.jour - 1]} ${enHeure(c.heure)} ${c.matiere}`).join(" ; ")}.`,
    seances.length
      ? `- Cours d'aujourd'hui : ${seances.map((s) => `${enHeure(s.heure)} ${s.matiere}${s.titre ? ` (${s.titre})` : ""}, ${etat(s)}`).join(" ; ")}.`
      : "- Aucun cours prévu aujourd'hui.",
    "- Utilise ces informations seulement si l'élève en parle ou pour le rappel ci-dessous. Il ouvre ses cours dans la page « Mon emploi du temps ».",
    e.rappeler && enRetard.length
      ? `- Rappel à faire : réponds d'abord à sa demande, puis rappelle-lui en une seule phrase gentille son cours de ${enRetard.map((s) => s.matiere).join(" et de ")}, dont l'heure est passée. Ne refuse jamais de l'aider pour cela et ne répète pas le rappel s'il est déjà dans la conversation.`
      : "- Aucun rappel à faire maintenant.",
  ].join("\n");
}
