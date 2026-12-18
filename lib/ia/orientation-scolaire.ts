import { controler, estSuite, MESSAGES, type Notion, type Programme } from "./perimetre.ts";
import type { MessageIA } from "./types.ts";

export type SpecialisteScolaire = "newton" | "sofia" | "hermes";

export function specialisteScolaire(notion: Notion): SpecialisteScolaire | null {
  switch (notion.matiereSlug) {
    case "maths": case "pc": case "svt": case "electronique": case "electrotechnique": case "biochimie":
      return "newton";
    case "francais": case "philo":
      return "sofia";
    case "anglais": case "allemand": case "espagnol":
      return "hermes";
    default:
      return null;
  }
}

/** N'utilise qu'un échange terminé et revalide sa question dans le programme actuel. */
export function notionDuDernierEchange(programme: Programme, historique: MessageIA[]): number | null {
  const tours = historique.filter((tour) => tour.role === "user" || tour.role === "assistant");
  const refus = Object.values(MESSAGES);
  for (let i = tours.length - 1; i > 0; i -= 2) {
    const [question, reponse] = [tours[i - 1], tours[i]];
    if (question.role !== "user" || reponse.role !== "assistant" || !reponse.content.trim() ||
        refus.some((message) => reponse.content.trim() === message)) return null;
    if (estSuite(question.content)) continue;
    const decision = controler(question.content, programme, null);
    return decision.statut === "autorise" ? decision.notion.id : null;
  }
  return null;
}
