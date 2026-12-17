"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdminPermission } from "@/lib/admin-access";

import { createAdminClient } from "@/lib/supabase/admin";


function retour(message: string, ok = false): never {
  redirect(`/admin/utilisateurs?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function retirerAbonnement(formData: FormData) {
  const acces = await requireAdminPermission("users:manage");
  const userId = String(formData.get("user_id") ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId))
    retour("Compte introuvable.");
  const { data, error } = await createAdminClient().rpc("admin_revoke_subscription", {
    p_actor: acces.userId,
    p_user: userId,
  });
  if (error || data !== "ok") retour("Impossible de retirer cet abonnement.");

  revalidatePath("/admin/utilisateurs");
  retour("Abonnement retiré.", true);
}
