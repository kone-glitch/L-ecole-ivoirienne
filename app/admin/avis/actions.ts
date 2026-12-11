"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminPermission, requirePrincipalAdmin } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function retour(message: string, ok = false): never {
  redirect(`/admin/avis?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function changerEtatAvis(formData: FormData) {
  const acces = await requireAdminPermission("reviews:manage");

  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!UUID.test(id) || (status !== "new" && status !== "read")) {
    retour("Les informations de l’avis sont invalides.");
  }

  const { error } = await createAdminClient()
    .from("site_reviews")
    .update({ status })
    .eq("id", id);

  if (error) retour("Impossible de modifier cet avis.");

  await logAdminAction({ actorId: acces.userId, action: "review.status.updated", resourceType: "site_reviews", resourceId: id, details: { status } });

  revalidatePath("/admin/avis");
  retour(status === "read" ? "Avis marqué comme lu." : "Avis marqué comme non lu.", true);
}

export async function supprimerAvis(formData: FormData) {
  const acces = await requireAdminPermission("reviews:manage");

  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) retour("L’identifiant de l’avis est invalide.");

  const { error } = await createAdminClient().from("site_reviews").delete().eq("id", id);
  if (error) retour("Impossible de supprimer cet avis.");

  await logAdminAction({ actorId: acces.userId, action: "review.deleted", resourceType: "site_reviews", resourceId: id });

  revalidatePath("/admin/avis");
  retour("Avis supprimé.", true);
}

export async function basculerAffichageAvis(formData: FormData) {
  const acces = await requirePrincipalAdmin();

  const valeur = String(formData.get("visible") ?? "");
  if (valeur !== "true" && valeur !== "false") {
    retour("Le réglage d’affichage est invalide.");
  }

  const visible = valeur === "true";
  const { error } = await createAdminClient().from("app_settings").upsert({
    key: "site_reviews_dashboard_visible",
    value: visible,
    description: "Affiche ou masque le total des étoiles dans les espaces élève et parent",
  });

  if (error) retour("Impossible d’enregistrer le réglage d’affichage.");

  await logAdminAction({ actorId: acces.userId, action: "reviews.dashboard_visibility.updated", resourceType: "app_settings", resourceId: "site_reviews_dashboard_visible", details: { visible } });

  revalidatePath("/admin/avis");
  revalidatePath("/parent");
  revalidatePath("/eleve");
  retour(
    visible
      ? "Le total des étoiles est visible dans les espaces élève et parent."
      : "Le total des étoiles est masqué dans les espaces élève et parent.",
    true,
  );
}
