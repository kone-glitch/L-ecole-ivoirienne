"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdminPermission } from "@/lib/admin-access";

import { createAdminClient } from "@/lib/supabase/admin";
import { logAdminAction } from "@/lib/admin-audit";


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

export async function verifierMajeur(formData: FormData) {
  const acces = await requireAdminPermission("users:manage");
  const userId = String(formData.get("user_id") ?? "");
  const verifier = formData.get("verifier") === "oui";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId))
    retour("Compte introuvable.");

  const { data, error } = await createAdminClient().rpc("ai_admin_set_student_adult", {
    p_user: userId, p_verified: verifier,
  });
  if (error || data !== true) retour(verifier
    ? "Impossible de confirmer la majorité. Le compte doit être scolaire et avoir une date de naissance valide correspondant à 18 ans ou plus."
    : "La vérification d’âge n’a pas pu être retirée.");

  await logAdminAction({
    actorId: acces.userId,
    action: verifier ? "student.adult_verified" : "student.adult_verification_revoked",
    resourceType: "profile",
    resourceId: userId,
  });
  revalidatePath("/admin/utilisateurs");
  retour(verifier ? "Majeur vérifié pour ce compte." : "Vérification de majorité retirée.", true);
}
