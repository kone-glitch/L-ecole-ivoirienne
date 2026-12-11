import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

export async function logAdminAction({
  actorId,
  action,
  resourceType,
  resourceId = null,
  result = "success",
  details = {},
}: {
  actorId: string;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  result?: "success" | "failure";
  details?: Record<string, unknown>;
}) {
  const { error } = await createAdminClient().from("admin_audit_logs").insert({
    actor_id: actorId,
    action,
    resource_type: resourceType,
    resource_id: resourceId,
    result,
    details,
  });

  if (error) {
    console.error("[admin-audit] Échec d’écriture du journal", error.code);
    throw new Error("Le journal de sécurité n’a pas pu enregistrer cette action.");
  }
}
