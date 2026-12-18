// LEI Intelligence Engine : seul chemin autorisé vers une requête IA payante.
// Ordre immuable : réserver le budget, appeler, enregistrer le coût réel.
import type { Perimetre } from "./perimetre.ts";
import type { AgentIA, DemandeIA, Depot, Executer, Fournisseur, MessageIA, ReponseIA } from "./types";

const SORTIE_CONTROLE = 16;

// Un token représente au moins un octet : le nombre d'octets est donc un majorant,
// auquel on ajoute une marge pour la mise en forme de chaque message.
export function majorerJetons(messages: MessageIA[]): number {
  const encodeur = new TextEncoder();
  return messages.reduce((total, m) => total + encodeur.encode(m.content).length + 16, 64);
}

// Refus propres à un modèle : le modèle de secours garde une chance.
const REFUS_DU_MODELE = new Set(["modele_interdit", "modele_mineurs", "modele_trop_long", "plafond_requete"]);

export function creerRouteur({
  depot,
  fournisseur,
  consigne,
}: {
  depot: Depot;
  fournisseur: Fournisseur;
  consigne: (agent: AgentIA, perimetre?: Perimetre, cadre?: string) => string;
}): Executer {
  return async function executer(demande: DemandeIA): Promise<ReponseIA> {
    const agent = await depot.agent(demande.agentId, demande.utilisateurId ?? null, demande.chapitreScolaireId);
    if (!agent) return { ok: false, code: "agent_inactif" };
    // Verrou : aucun tuteur, présent ou futur, ne répond à un élève sans leçon autorisée ou cadre scolaire.
    if (agent.for_students && !demande.controle && !demande.perimetre && !demande.cadre) return { ok: false, code: "perimetre_requis" };
    if (!demande.messages.some((m) => m.role === "user" && m.content.trim()))
      return { ok: false, code: "demande_vide" };

    // Les règles passent toujours en premier ; l'appelant ne peut pas les retirer.
    const messages: MessageIA[] = [{ role: "system", content: demande.controle ?? consigne(agent, demande.perimetre, demande.cadre) }, ...demande.messages];
    const jetonsEntree = majorerJetons(messages);
    const maxSortie = Math.min(
      demande.controle ? SORTIE_CONTROLE : (demande.maxSortie ?? agent.max_output_tokens),
      agent.max_output_tokens,
    );
    // Deux tentatives au maximum : le modèle principal, puis celui de secours.
    const candidats = [agent.primary_model, agent.fallback_model].filter((id): id is string => Boolean(id));
    let code = "modele_interdit";

    for (const modeleId of candidats) {
      const modele = await depot.modele(modeleId);
      if (!modele) continue;

      const { statut, usageId } = await depot.reserver({
        agentId: agent.id,
        modeleId,
        utilisateurId: demande.utilisateurId ?? null,
        jetonsEntree,
        jetonsSortie: maxSortie,
        objet: demande.controle || demande.nonDecompte ? "controle" : "reponse",
        ...(demande.chapitreScolaireId != null ? { chapitreScolaireId: demande.chapitreScolaireId } : {}),
      });
      if (statut !== "ok" || !usageId) {
        code = statut === "ok" ? "erreur_budget" : statut;
        if (REFUS_DU_MODELE.has(statut)) continue;
        return { ok: false, code };
      }

      const resultat = await fournisseur({ modele, messages, maxSortie, temperature: demande.controle ? 0 : undefined });
      try {
        await depot.terminer(usageId, resultat);
      } catch {
        // La réservation reste comptée en entier : le budget ne peut pas être dépassé.
        console.error("[ia] coût non enregistré, réservation conservée", usageId);
      }

      if (resultat.ok)
        return { ok: true, texte: resultat.texte, tronque: resultat.tronque, modele: modeleId, usageId };
      code = resultat.code;
      if (!resultat.essayerAutre) break;
    }
    return { ok: false, code };
  };
}
