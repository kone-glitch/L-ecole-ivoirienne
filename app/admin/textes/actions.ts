"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAdminAction } from "@/lib/admin-audit";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { DEFAULT_HOME_COPY } from "@/lib/site-config";
import { createClient } from "@/lib/supabase/server";

function retour(message: string, ok = false): never {
  redirect(`/admin/textes?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function enregistrerTextesSite(formData: FormData) {
  const admin = await requirePrincipalAdmin();
  const copy: Record<string, string> = {};

  for (const [key, defaut] of Object.entries(DEFAULT_HOME_COPY)) {
    const value = String(formData.get(key) ?? "").trim();
    if (!value || value.length > 300) {
      retour(`Le champ « ${key} » doit contenir entre 1 et 300 caractères.`);
    }
    copy[key] = value;
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_site_homepage_copy", { p_copy: copy });

  if (error) {
    await logAdminAction({
      actorId: admin.userId,
      action: "site.homepage_copy.update.failed",
      resourceType: "site_public_config",
      resourceId: "1",
      result: "failure",
      details: { error: error.code ?? "unknown" },
    });
    retour("Impossible d’enregistrer les textes. Vérifie que la migration Supabase a été appliquée.");
  }

  revalidatePath("/", "layout");
  revalidatePath("/admin/textes");
  retour("Textes de l’accueil enregistrés.", true);
}
