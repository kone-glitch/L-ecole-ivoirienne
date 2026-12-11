"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ADMIN_PERMISSION_OPTIONS } from "@/lib/admin-permissions";
import { logAdminAction } from "@/lib/admin-audit";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createClient } from "@/lib/supabase/server";

function retour(message: string, ok = false): never {
  redirect(`/admin/securite?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function enregistrerAccesAdmin(formData: FormData) {
  const admin = await requirePrincipalAdmin();
  const userId = String(formData.get("user_id") ?? "");
  const revoke = formData.get("revoke") === "true";
  const permissions = revoke
    ? null
    : Array.from(new Set(formData.getAll("permission").map(String)));

  if (!/^[0-9a-f-]{36}$/i.test(userId)) retour("Choisis un compte valide.");
  if (permissions && permissions.some((permission) =>
    !ADMIN_PERMISSION_OPTIONS.some((option) => option.id === permission),
  )) retour("La liste des autorisations contient une valeur inconnue.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_admin_membership", {
    p_user_id: userId,
    p_permissions: permissions,
  });

  if (error) {
    await logAdminAction({
      actorId: admin.userId,
      action: revoke ? "admin.access.revocation.failed" : "admin.access.update.failed",
      resourceType: "profile",
      resourceId: userId,
      result: "failure",
      details: { error: error.code ?? "unknown" },
    });
    retour(error.message.includes("introuvable") ? "Compte introuvable." : "Modification des accès refusée ou impossible.");
  }

  revalidatePath("/admin/securite");
  revalidatePath("/admin");
  retour(revoke ? "Accès administrateur retirés." : "Autorisations enregistrées.", true);
}
