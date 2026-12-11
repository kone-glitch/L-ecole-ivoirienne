"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdminPermission } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { createAdminClient } from "@/lib/supabase/admin";

const MOYENS = ["wave", "orange", "mtn", "moov", "especes", "autre"];

function retour(message: string, ok = false): never {
  redirect(`/admin/utilisateurs?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function activerManuellement(formData: FormData) {
  const acces = await requireAdminPermission("users:manage");
  const userId = String(formData.get("user_id") ?? "");
  const planId = Number(formData.get("plan_id"));
  const moyen = String(formData.get("moyen") ?? "");
  const reference = String(formData.get("reference") ?? "").trim();

  if (!MOYENS.includes(moyen)) retour("Choisis le moyen de paiement reçu.");
  if (reference.length < 3)
    retour("Indique la référence de la transaction (3 caractères minimum) pour garder la preuve.");

  const admin = createAdminClient();
  const { data: plan } = await admin.from("plans").select("id, price_xof").eq("id", planId).single();
  if (!plan) retour("Offre introuvable.");
  const { data: cible } = await admin
    .from("profiles")
    .select("id, full_name, role")
    .eq("id", userId)
    .single();
  if (!cible) retour("Compte introuvable.");
  if (cible.role === "admin") retour("On n'active pas d'abonnement sur un compte administrateur.");

  const { data: paiement, error } = await admin
    .from("payments")
    .insert({
      parent_id: cible.id,
      plan_id: plan.id,
      provider: `manuel-${moyen}`,
      provider_ref: `manuel:${moyen}:${reference}`.slice(0, 120),
      amount_xof: plan.price_xof,
      status: "pending",
    })
    .select("id")
    .single();
  if (error || !paiement) {
    retour(
      error?.code === "23505"
        ? "Cette référence a déjà été enregistrée : l'abonnement n'a pas été activé une seconde fois."
        : "Impossible d'enregistrer le paiement."
    );
  }

  const { data: resultat } = await admin.rpc("activate_subscription", { p_payment: paiement.id });
  revalidatePath("/admin/utilisateurs");
  if (resultat !== "active") retour("Activation impossible (" + String(resultat) + ").");
  await logAdminAction({
    actorId: acces.userId,
    action: "subscription.activated.manually",
    resourceType: "subscriptions",
    resourceId: cible.id,
    details: { planId: plan.id, paymentId: paiement.id, provider: `manuel-${moyen}`, reference },
  });
  retour(`Abonnement activé pour ${cible.full_name}.`, true);
}

export async function retirerAbonnement(formData: FormData) {
  const acces = await requireAdminPermission("users:manage");
  const userId = String(formData.get("user_id") ?? "");
  const admin = createAdminClient();
  const maintenant = new Date().toISOString();

  const { error: erreurFutures } = await admin.from("subscriptions").delete().eq("parent_id", userId).gt("starts_at", maintenant);
  const { error: erreurActives } = await admin
    .from("subscriptions")
    .update({ ends_at: maintenant })
    .eq("parent_id", userId)
    .lte("starts_at", maintenant)
    .gt("ends_at", maintenant);
  if (erreurFutures || erreurActives) retour("Impossible de retirer cet abonnement.");

  await logAdminAction({
    actorId: acces.userId,
    action: "subscription.revoked",
    resourceType: "subscriptions",
    resourceId: userId,
  });

  revalidatePath("/admin/utilisateurs");
  retour("Abonnement retiré.", true);
}
