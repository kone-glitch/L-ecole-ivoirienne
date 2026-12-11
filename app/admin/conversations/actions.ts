"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdminPermission } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { createAdminClient } from "@/lib/supabase/admin";

function retour(message: string, ok = false): never {
  redirect(`/admin/conversations?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function supprimerUne(formData: FormData) {
  const acces = await requireAdminPermission("conversations:manage");
  const id = String(formData.get("id") ?? "");
  const { error } = await createAdminClient().from("conversations").delete().eq("id", id);
  if (error) retour("Impossible de supprimer cette conversation.");
  await logAdminAction({ actorId: acces.userId, action: "conversation.deleted", resourceType: "conversations", resourceId: id });
  revalidatePath("/admin/conversations");
  retour("Conversation supprimée.", true);
}

export async function purger(formData: FormData) {
  const acces = await requireAdminPermission("conversations:manage");
  const jours = Number(formData.get("jours"));
  if (!Number.isInteger(jours) || jours < 1) retour("Indique un nombre de jours (1 minimum).");
  const { data, error } = await createAdminClient().rpc("purge_old_conversations", { p_days: jours });
  if (error) retour("Erreur : " + error.message);
  await logAdminAction({ actorId: acces.userId, action: "conversations.purged", resourceType: "conversations", details: { inactiveDays: jours, deletedCount: Number(data ?? 0) } });
  revalidatePath("/admin/conversations");
  retour(`${data ?? 0} conversation(s) supprimée(s).`, true);
}

export async function regler(formData: FormData) {
  const acces = await requireAdminPermission("conversations:manage");
  const jours = Number(formData.get("jours"));
  if (!Number.isInteger(jours) || jours < 0 || jours > 3650)
    retour("Nombre de jours invalide (0 pour ne jamais supprimer).");
  const { error } = await createAdminClient().from("app_settings").upsert({
    key: "conversation_retention_days",
    value: jours,
    description: "Les conversations inactives plus anciennes sont supprimées automatiquement (0 = jamais)",
  });
  if (error) retour("Erreur : " + error.message);
  await logAdminAction({ actorId: acces.userId, action: "conversation.retention.updated", resourceType: "app_settings", resourceId: "conversation_retention_days", details: { days: jours } });
  revalidatePath("/admin/conversations");
  retour(
    jours === 0
      ? "Suppression automatique désactivée."
      : `Durée de conservation réglée à ${jours} jours.`,
    true
  );
}
