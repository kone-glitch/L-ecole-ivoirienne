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

export async function enregistrerTokensTuteur(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const offre = String(formData.get("tier") ?? "");
  if (!OFFRES.includes(offre)) retour("Offre invalide.");
  const brut = String(formData.get("school_tokens_per_day") ?? "").trim();
  const plafond = brut === "" ? null : entier(brut, 1, 100000000);
  if (brut !== "" && plafond === null) retour("Saisis un plafond de tokens positif, ou laisse le champ vide pour conserver le quota de questions.");
  const { error } = await createAdminClient().from("tier_limits").update({ school_tokens_per_day: plafond }).eq("tier", offre);
  if (error) retour("Le réglage des tokens n’a pas été enregistré.");
  await logAdminAction({ actorId: acces.userId, action: "offer.school_tokens.updated", resourceType: "tier_limits", resourceId: offre });
  revalidatePath("/admin/offres");
  revalidatePath("/eleve");
  revalidatePath("/eleve/tuteur");
  retour(plafond === null ? "Quota de questions conservé." : "Crédit quotidien de tokens enregistré.", true);
}

// 200 FCFA est le minimum accepté au paiement.
const PRIX_INVALIDE = "Le prix doit être un multiple de 5 FCFA (200 au minimum).";

function lirePrix(formData: FormData): number | null {
  const prix = entier(formData.get("price_xof"), 200, 10000000);
  return prix !== null && prix % 5 === 0 ? prix : null;
}

export async function enregistrerPrixParcours(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const id = Number(formData.get("id"));
  const prix = lirePrix(formData);
  if (!Number.isInteger(id) || id < 1) retour("Tarif introuvable.");
  if (prix === null) retour(PRIX_INVALIDE);

  const { data, error } = await createAdminClient()
    .from("plans_parcours")
    .update({ price_xof: prix, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error || !data) retour("Le tarif n'a pas pu être enregistré.");

  await logAdminAction({ actorId: acces.userId, action: "offer.future_price.updated", resourceType: "plans_parcours", resourceId: String(id), details: { price_xof: prix } });

  revalidatePath("/admin/offres");
  retour("Tarif enregistré. Cette offre n'est pas encore en vente.", true);
}

export async function enregistrerPrix(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const id = Number(formData.get("plan_id"));
  const prix = lirePrix(formData);
  if (!Number.isInteger(id) || id < 1) retour("Forfait introuvable.");
  if (prix === null) retour(PRIX_INVALIDE);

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
