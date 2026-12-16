/** Nom montré à l'élève. Il suit l'agent réglé par l'administration ; Athéna répond par défaut. */
const NOMS: Record<string, string> = { athena: "Athéna", newton: "Newton", sofia: "Sofia", hermes: "Hermès", nova: "Nova" };

export function nomTuteur(agentId: string | null | undefined): string {
  return NOMS[agentId ?? "athena"] ?? NOMS.athena;
}
