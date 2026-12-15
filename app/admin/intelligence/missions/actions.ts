"use server";

import { requirePrincipalAdmin } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { executerAgent } from "@/lib/ia";
import { lireMission, messageErreur } from "@/lib/ia/missions";

export type ResultatMission = { ok: true; texte: string; tronque: boolean } | { ok: false; erreur: string };

export async function confierMission(agentId: string, historique: unknown): Promise<ResultatMission> {
  const acces = await requirePrincipalAdmin();
  const messages = lireMission(historique);
  if (typeof agentId !== "string" || !messages) return { ok: false, erreur: "Demande vide ou trop longue." };

  try {
    const r = await executerAgent({ agentId, messages, utilisateurId: acces.userId });
    if (!r.ok) return { ok: false, erreur: messageErreur(r.code) };
    // Le contenu de la mission n'est pas enregistré, seulement le fait qu'elle a eu lieu.
    await logAdminAction({ actorId: acces.userId, action: "ai.mission.run", resourceType: "ai_agents", resourceId: agentId });
    return { ok: true, texte: r.texte, tronque: r.tronque };
  } catch {
    console.error("[ia] mission interrompue", agentId);
    return { ok: false, erreur: messageErreur("") };
  }
}
