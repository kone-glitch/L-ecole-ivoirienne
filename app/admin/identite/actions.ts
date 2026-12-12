"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAdminAction } from "@/lib/admin-audit";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createClient } from "@/lib/supabase/server";
import { isSiteThemeId } from "@/lib/site-themes";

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
    try {
      await logAdminAction({
        actorId: admin.userId,
        action: "site.secondary_color.update.failed",
        resourceType: "site_public_config",
        resourceId: "1",
        result: "failure",
        details: { error: error.code ?? "unknown" },
      });
    } catch {
      console.error("[site-config] Échec RPC et journal de sécurité", error.code ?? "unknown");
      retour("Supabase a refusé l’enregistrement (" + (error.code ?? "erreur inconnue") + ") et le journal de sécurité est indisponible. La migration des paramètres et du journal doit être appliquée.");
    }
    retour("Impossible d’enregistrer la couleur (" + (error.code ?? "erreur Supabase") + "). Vérifie que la migration des paramètres du site est appliquée.");
  }

  revalidatePath("/", "layout");
  revalidatePath("/admin/identite");
  retour("Couleur complémentaire enregistrée.", true);
}

export async function enregistrerTheme(formData: FormData) {
  const admin = await requirePrincipalAdmin();
  const theme = String(formData.get("theme_id") ?? "");
  if (!isSiteThemeId(theme)) retour("Choisis l’un des thèmes proposés.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_site_theme", { p_theme: theme });
  if (error) {
    const messagesP0001: Record<string, string> = {
      "Thème inconnu.":
        "Supabase ne reconnaît pas ce thème. Applique la migration 20261214_add_bleu_safran_theme.sql après la migration 20261213_global_visual_identity.sql.",
      "Seul l’administrateur principal peut changer le thème du site.":
        "Supabase refuse ce changement : le compte connecté n’est pas reconnu comme administrateur principal. Vérifie la configuration platform_admin_control.",
      "Configuration du site introuvable.":
        "La ligne de configuration du site (id = 1) manque dans Supabase. Vérifie l’application des migrations 20261212 et 20261213.",
    };
    const messageThemeError =
      error.code === "P0001" ? messagesP0001[error.message] : undefined;

    try {
      await logAdminAction({
        actorId: admin.userId,
        action: "site.theme.update.failed",
        resourceType: "site_public_config",
        resourceId: "1",
        result: "failure",
        details: { error: error.code ?? "unknown" },
      });
    } catch {
      console.error("[site-theme] Échec RPC et journal de sécurité", error.code ?? "unknown");
      retour(
        `${messageThemeError ?? `Le thème n’a pas été enregistré (${error.code ?? "erreur Supabase"}).`} La tentative n’a pas non plus pu être inscrite dans le journal de sécurité.`,
      );
    }

    retour(
      messageThemeError ??
        "Le thème n’a pas été enregistré (" +
          (error.code ?? "erreur Supabase") +
          "). Vérifie la migration de l’identité visuelle.",
    );
  }

  revalidatePath("/", "layout");
  revalidatePath("/admin", "layout");
  retour("Thème appliqué à tout le site.", true);
}

export async function reinitialiserCouleur(formData: FormData) {
  const admin = await requirePrincipalAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("reset_site_secondary_color");

  if (error) {
    try {
      await logAdminAction({
        actorId: admin.userId,
        action: "site.secondary_color.reset.failed",
        resourceType: "site_public_config",
        resourceId: "1",
        result: "failure",
        details: { error: error.code ?? "unknown" },
      });
    } catch {
      console.error("[site-config] Échec réinitialisation et journal", error.code ?? "unknown");
      retour("La couleur n’a pas été réinitialisée : la migration Supabase des paramètres et du journal est absente ou incomplète.");
    }
    retour("La couleur n’a pas été réinitialisée (" + (error.code ?? "erreur Supabase") + ").");
  }

  revalidatePath("/", "layout");
  revalidatePath("/admin/identite");
  retour("Couleur du thème restaurée.", true);
}
