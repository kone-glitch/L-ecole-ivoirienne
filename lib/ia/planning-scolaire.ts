export type DemandePlanning = "jour" | "emploi" | "proposer";

function standardiser(question: string) {
  return question.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ").replace(/ +/g, " ").trim();
}

/** Les questions de cours restent dans le parcours pédagogique normal. */
export function demandePlanningScolaire(question: string): DemandePlanning | null {
  let t = standardiser(question);
  // Variante fréquente sans apostrophe ni espace.
  t = t.replace(/\baujourd ?h?ui\b/g, "aujourd hui");
  t = t.replace(/^(?:(?:salut|bonjour|bonsoir)\s+)?(?:athena\s+)?/, "").replace(/\s+(?:stp|svp|s il te plait|merci)$/, "");
  if (/^(?:(?:on|je) (?:fait|fais|va faire) quoi|quoi (?:faire|reviser)|qu est ce qu on (?:fait|va faire)|que (?:dois je|peux tu me conseiller de) reviser|quel(?:s)? (?:cours|exercices)(?: (?:j ai|on a))?) aujourd hui$/.test(t)) return "jour";
  if (/^(?:on a quoi|qu est ce qu on a|on fait quoi|quoi reviser) (?:ce soir|ce matin)$/.test(t)) return "jour";
  if (/^(?:propose|fais|prepare|cree|construis|organise)(?: moi)? (?:(?:un|l|mon) )?(?:emploi du temps|planning|programme de revisions?)$/.test(t)
      || /^aide moi a organiser (?:mon emploi du temps|mes revisions)$/.test(t)) return "proposer";
  if (/^(?:(?:montre|affiche|donne|rappelle)(?: moi)? |quel est )?(?:mon|l) (?:emploi du temps|planning)(?: de (?:la semaine|ma classe))?$/.test(t)) return "emploi";
  return null;
}

export type CreneauPlanning = { jour: number; heure: string; matiere: string };
const JOURS = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];

function heureLisible(heure: string) {
  const m = /^(\d{2}):(\d{2})/.exec(heure);
  return m ? `${Number(m[1])} h${m[2] === "00" ? "" : " " + m[2]}` : "";
}
function ligne(c: CreneauPlanning) {
  return `${JOURS[c.jour]} · ${heureLisible(c.heure)} · ${c.matiere}`;
}

export function formulerPlanningScolaire(
  demande: DemandePlanning, infos: { creneaux: CreneauPlanning[]; matieres: string[]; maintenant: Date; lectureOk: boolean; annonces?: CreneauPlanning[] },
) {
  const { creneaux, matieres, maintenant, lectureOk } = infos;
  const c = creneaux.filter((x) => !!JOURS[x.jour] && !!heureLisible(x.heure) && x.matiere);
  if (demande === "jour") {
    const aujourdhui = c.filter((x) => x.jour === maintenant.getUTCDay());
    if (aujourdhui.length) return "Voici ton planning pour aujourd’hui (heure d’Abidjan) :\n" + aujourdhui.map(ligne).join("\n");
    if (infos.annonces?.length) return "Voici ce qui est programmé aujourd’hui pour ta classe (heure d’Abidjan) :\n" + infos.annonces.map(ligne).join("\n") + "\nOuvre tes cours à l’heure indiquée pour voir ce qui est disponible avec ton compte.";
    if (lectureOk && c.length) return "Ton emploi du temps ne prévoit pas de séance aujourd’hui. Tu peux relire ta dernière leçon ou refaire un exercice que tu as déjà commencé.";
    return lectureOk
      ? "Je ne vois pas de séance enregistrée pour aujourd’hui. Ouvre l’onglet « Emploi du temps » pour vérifier les créneaux disponibles. En attendant, tu peux me donner une notion à réviser."
      : "Je n’ai pas pu vérifier ton emploi du temps. Ouvre l’onglet « Emploi du temps » pour voir ta séance. Je peux aussi t’aider à réviser une notion que tu me donnes.";
  }
  if (demande === "emploi" && c.length) {
    const ord = (j: number) => (j + 6) % 7;
    return "Voici tes créneaux enregistrés (heure d’Abidjan) :\n" +
      [...c].sort((a,b)=>ord(a.jour)-ord(b.jour)||a.heure.localeCompare(b.heure))
        .slice(0, 8).map(ligne).join("\n") +
      (c.length > 8 ? "\nOuvre « Emploi du temps » pour voir la suite." : "");
  }
  const sujets = [...new Set(matieres)].filter(Boolean).slice(0,4);
  const groupes = sujets.length ? sujets : ["ton cours du moment","un exercice à refaire","une notion difficile","une révision"];
  const proposition = [1,3,5,6].map((jour,i)=>ligne({jour,heure:"18:00",matiere:groupes[i % groupes.length]}));
  const intro = demande === "emploi"
    ? (lectureOk ? "Je ne vois pas d’emploi du temps enregistré. Voici une suggestion, pas un horaire officiel :" : "Je n’ai pas pu lire ton emploi du temps. Voici une suggestion, pas un horaire officiel :")
    : "Voici une proposition de révision : une matière par jour, quatre séances par semaine (heure d’Abidjan).";
  return intro + "\n" + proposition.join("\n") + "\nJe n’ai rien changé à ton emploi du temps.";
}
