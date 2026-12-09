"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

async function verifierAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  const { data: moi } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (moi?.role !== "admin") redirect("/parent");
}

function retour(message: string, ok = false): never {
  redirect(`/admin/conversations?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function supprimerUne(formData: FormData) {
  await verifierAdmin();
  const id = String(formData.get("id") ?? "");
  await createAdminClient().from("conversations").delete().eq("id", id);
  revalidatePath("/admin/conversations");
  retour("Conversation supprimée.", true);
}

export async function purger(formData: FormData) {
  await verifierAdmin();
  const jours = Number(formData.get("jours"));
  if (!Number.isInteger(jours) || jours < 1) retour("Indique un nombre de jours (1 minimum).");
  const { data, error } = await createAdminClient().rpc("purge_old_conversations", { p_days: jours });
  if (error) retour("Erreur : " + error.message);
  revalidatePath("/admin/conversations");
  retour(`${data ?? 0} conversation(s) supprimée(s).`, true);
}

export async function regler(formData: FormData) {
  await verifierAdmin();
  const jours = Number(formData.get("jours"));
  if (!Number.isInteger(jours) || jours < 0 || jours > 3650)
    retour("Nombre de jours invalide (0 pour ne jamais supprimer).");
  const { error } = await createAdminClient().from("app_settings").upsert({
    key: "conversation_retention_days",
    value: jours,
    description: "Les conversations inactives plus anciennes sont supprimées automatiquement (0 = jamais)",
  });
  if (error) retour("Erreur : " + error.message);
  revalidatePath("/admin/conversations");
  retour(
    jours === 0
      ? "Suppression automatique désactivée."
      : `Durée de conservation réglée à ${jours} jours.`,
    true
  );
}
