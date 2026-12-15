"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { createAdminClient } from "@/lib/supabase/admin";

const OFFRES = ["gratuit", "standard", "premium"];

function retour(message: string, ok = false): never {
  redirect(`/admin/offres?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

function entier(valeur: FormDataEntryValue | null, min: number, max: number): number | null {
  const t = String(valeur ?? "").trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
}

export async function enregistrerLimites(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const offre = String(formData.get("tier") ?? "");
  if (!OFFRES.includes(offre)) retour("Offre invalide.");

  const messages = entier(formData.get("ai_messages_per_day"), 0, 20000);
  const enfants = entier(formData.get("max_children"), 1, 20);
  const brutQuiz = String(formData.get("quizzes_per_day") ?? "").trim();
  const quiz = brutQuiz === "" ? null : entier(brutQuiz, 0, 1000);

  if (messages === null || messages % 2 !== 0)
    retour("Messages par jour : saisis un nombre pair entre 0 et 20 000.");
  const questions = messages / 2;
  if (enfants === null) retour("Enfants maximum : un nombre entre 1 et 20.");
  if (brutQuiz !== "" && quiz === null)
    retour("Quiz par jour : un nombre entre 0 et 1 000, ou laisse vide pour illimité.");

  const { error } = await createAdminClient()
    .from("tier_limits")
    .update({
      ai_questions_per_day: questions,
      quizzes_per_day: quiz,
      max_children: enfants,
      can_download: formData.get("can_download") === "on",
      detailed_ai: formData.get("detailed_ai") === "on",
      full_dashboard: formData.get("full_dashboard") === "on",
    })
    .eq("tier", offre);
  if (error) retour("Erreur : " + error.message);

  await logAdminAction({ actorId: acces.userId, action: "offer.limits.updated", resourceType: "tier_limits", resourceId: offre });

  revalidatePath("/admin/offres");
  retour(`Limites de l'offre ${offre} enregistrées.`, true);
}

export async function enregistrerPrix(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const id = Number(formData.get("plan_id"));
  const prix = entier(formData.get("price_xof"), 100, 10000000);
  if (!Number.isInteger(id) || id < 1) retour("Forfait introuvable.");
  if (prix === null || prix % 100 !== 0)
    retour("Le prix doit être un multiple de 100 FCFA (100 au minimum).");

  const { error } = await createAdminClient()
    .from("plans")
    .update({ price_xof: prix, active: formData.get("active") === "on" })
    .eq("id", id);
  if (error) retour("Erreur : " + error.message);

  await logAdminAction({ actorId: acces.userId, action: "offer.price.updated", resourceType: "plans", resourceId: String(id), details: { price_xof: prix, active: formData.get("active") === "on" } });

  revalidatePath("/admin/offres");
  retour("Forfait enregistré.", true);
}

export async function enregistrerPlafond(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const messages = entier(formData.get("messages_total"), 0, 2000000);
  if (messages === null || messages % 2 !== 0)
    retour("Plafond global : saisis un nombre pair entre 0 et 2 000 000 messages.");
  const echanges = messages / 2;

  const { error } = await createAdminClient().from("app_settings").upsert({
    key: "free_ai_global_daily_cap",
    value: echanges,
    description: "Total de questions IA gratuites par jour pour toute la plateforme",
  });
  if (error) retour("Erreur : " + error.message);

  await logAdminAction({
    actorId: acces.userId,
    action: "platform.ai_cap.updated",
    resourceType: "app_settings",
    resourceId: "free_ai_global_daily_cap",
    details: { messages_per_day: messages, exchanges_per_day: echanges },
  });

  revalidatePath("/admin/offres");
  retour(
    `Plafond global réglé à ${messages} messages, soit ${echanges} échanges gratuits par jour.`,
    true
  );
}
