"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAdminAction } from "@/lib/admin-audit";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createClient } from "@/lib/supabase/server";

function retour(message: string, ok = false): never {
  redirect(`/admin/identite?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function enregistrerIdentite(formData: FormData) {
  const admin = await requirePrincipalAdmin();
  const secondary = String(formData.get("secondary_color") ?? "");
  const hex = /^#[0-9a-fA-F]{6}$/;
  if (!hex.test(secondary)) retour("Choisis une couleur complémentaire hexadécimale valide.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_site_secondary_color", {
    p_color: secondary.toUpperCase(),
  });

  if (error) {
    await logAdminAction({
      actorId: admin.userId,
      action: "site.secondary_color.update.failed",
      resourceType: "site_public_config",
      resourceId: "1",
      result: "failure",
      details: { error: error.code ?? "unknown" },
    });
    retour("Impossible d’enregistrer la couleur. Vérifie que la migration Supabase a été appliquée.");
  }

  revalidatePath("/", "layout");
  revalidatePath("/admin/identite");
  retour("Couleur complémentaire enregistrée.", true);
}
