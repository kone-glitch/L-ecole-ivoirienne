import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { creerOpenRouter } from "./openrouter";
import { consigneAgent } from "./regles";
import { creerRouteur } from "./routeur";
import type { Depot } from "./types";

function creerDepot(): Depot {
  const admin = createAdminClient();
  return {
    async agent(id) {
      const { data, error } = await admin
        .from("ai_agents")
        .select("id, name, for_students, rules, primary_model, fallback_model, max_output_tokens")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error("Registre des agents indisponible.");
      return data;
    },
    async modele(id) {
      const { data, error } = await admin
        .from("ai_models")
        .select("id, input_usd_per_m, output_usd_per_m, reasoning")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error("Registre des modèles indisponible.");
      return (
        data && {
          ...data,
          input_usd_per_m: Number(data.input_usd_per_m),
          output_usd_per_m: Number(data.output_usd_per_m),
        }
      );
    },
    async reserver(d) {
      const { data, error } = await admin.rpc("ai_reserve_budget", {
        p_agent: d.agentId,
        p_model: d.modeleId,
        p_user: d.utilisateurId,
        p_input_tokens: d.jetonsEntree,
        p_output_tokens: d.jetonsSortie,
      });
      const ligne = data?.[0];
      // Sans réponse claire de la base, la requête n'est pas lancée.
      if (error || !ligne) return { statut: "erreur_budget", usageId: null };
      return { statut: ligne.status, usageId: ligne.usage_id };
    },
    async terminer(usageId, r) {
      const { error } = await admin.rpc("ai_finish_usage", {
        p_usage: usageId,
        p_billed: r.facture,
        p_cost: r.cout,
        p_input_tokens: r.jetonsEntree,
        p_output_tokens: r.jetonsSortie,
        p_generation: r.generationId,
        p_error: r.ok ? null : r.code,
      });
      if (error) throw new Error("Coût non enregistré.");
    },
  };
}

export function executerAgent(demande: Parameters<ReturnType<typeof creerRouteur>>[0]) {
  return creerRouteur({
    depot: creerDepot(),
    fournisseur: creerOpenRouter(process.env.OPENROUTER_API_KEY),
    consigne: consigneAgent,
  })(demande);
}
