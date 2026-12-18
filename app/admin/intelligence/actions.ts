"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireEquivalencesTokens } from "@/lib/tokens-tuteur";
import { TUTEUR_AVATAR_KEYS } from "@/lib/tuteurs";

function retour(message: string, ok = false): never {
  revalidatePath("/admin/intelligence");
  redirect(`/admin/intelligence?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function reglerConversionTokens(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const conversion = lireEquivalencesTokens(formData.get("conversion_tokens"), formData.get("conversion_syllables"), formData.get("conversion_words"));
  if (!conversion) retour("Saisis un nombre entier de tokens (de 1 à 1 000 000). Les syllabes et les mots sont facultatifs et acceptent jusqu’à quatre décimales.");
  const reglage = {
    conversion_tokens: conversion.tokens,
    conversion_syllables: conversion.syllabes,
    conversion_words: conversion.mots,
  };
  const { data, error } = await createAdminClient().from("ai_display_settings")
    .update(reglage)
    .eq("singleton", true).select("singleton").maybeSingle();
  if (error || !data) retour("La conversion n’a pas pu être enregistrée.");
  await logAdminAction({
    actorId: acces.userId,
    action: "ai.token_display.updated",
    resourceType: "ai_display_settings",
    details: reglage,
  });
  revalidatePath("/eleve/tuteur");
  revalidatePath("/eleve");
  retour(conversion.syllabes === null && conversion.mots === null ? "Équivalences désactivées." : "Équivalences enregistrées.", true);
}

export async function reglerPaiements(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const activer = formData.get("activer") === "oui";
  const admin = createAdminClient();

  if (activer) {
    if (!process.env.OPENROUTER_API_KEY) retour("Ajoute d'abord la clé du service IA sur le serveur.");
    const { count } = await admin
      .from("ai_agents")
      .select("id", { count: "exact", head: true })
      .eq("enabled", true);
    if (!count) retour("Aucun agent n'est actif : il n'y a rien à autoriser.");
  }

  const { error } = await admin
    .from("ai_budget_control")
    .update({
      paid_enabled: activer,
      stop_reason: activer ? null : "Arrêt demandé par l'administrateur",
      updated_at: new Date().toISOString(),
    })
    .eq("singleton", true);
  if (error) retour("Le réglage n'a pas pu être enregistré.");

  await logAdminAction({
    actorId: acces.userId,
    action: activer ? "ai.paid.enabled" : "ai.paid.stopped",
    resourceType: "ai_budget_control",
  });
  retour(activer ? "Requêtes payantes autorisées." : "Requêtes payantes arrêtées.", true);
}

export async function reglerEnveloppes(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const montants = ["pedagogie", "administration", "tests"].map((nom) => {
    const texte = String(formData.get(nom) ?? "").trim().replace(",", ".");
    return /^\d{1,4}(\.\d{1,2})?$/.test(texte) ? Number(texte) : null;
  });
  if (montants.includes(null)) retour("Saisis des montants en dollars, par exemple 1,50.");
  const [pedagogie, administration, tests] = montants as number[];

  const { data, error } = await createAdminClient().rpc("ai_set_envelopes", {
    p_pedagogie: pedagogie,
    p_administration: administration,
    p_tests: tests,
  });
  if (error) retour("Les plafonds n'ont pas pu être enregistrés.");
  if (!data) retour("Le total dépasse le budget utilisable : la réserve est protégée.");

  await logAdminAction({
    actorId: acces.userId,
    action: "ai.budgets.updated",
    resourceType: "ai_budgets",
    details: { pedagogie, administration, tests },
  });
  retour("Plafonds enregistrés.", true);
}

export async function activerAgent(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const id = String(formData.get("id") ?? "");
  const activer = formData.get("activer") === "oui";

  // Seuls les agents construits (ready) peuvent être activés : la base le vérifie aussi.
  const { data, error } = await createAdminClient()
    .from("ai_agents")
    .update({ enabled: activer })
    .eq("id", id)
    .eq("ready", true)
    .select("name")
    .maybeSingle();
  if (error || !data) retour("Cet agent ne peut pas être modifié pour le moment.");

  await logAdminAction({
    actorId: acces.userId,
    action: activer ? "ai.agent.enabled" : "ai.agent.disabled",
    resourceType: "ai_agents",
    resourceId: id,
  });
  retour(`${data.name} : ${activer ? "activé" : "désactivé"}.`, true);
}

export async function reglerOffreAgent(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const id = String(formData.get("id") ?? "");
  const offre = String(formData.get("min_tier") ?? "");
  if (!["gratuit", "standard", "premium"].includes(offre)) retour("Offre invalide.");

  const { data, error } = await createAdminClient()
    .from("ai_agents")
    .update({ min_tier: offre })
    .eq("id", id)
    .eq("for_students", true)
    .select("id, name")
    .maybeSingle();
  if (error || !data) retour("L'offre de cet agent n'a pas pu être enregistrée.");

  await logAdminAction({
    actorId: acces.userId,
    action: "ai.agent.tier.updated",
    resourceType: "ai_agents",
    resourceId: id,
    details: { min_tier: offre },
  });
  retour(`${data.name} : offre enregistrée.`, true);
}

export async function reglerAvatarAgent(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const id = String(formData.get("id") ?? "");
  const avatar = String(formData.get("avatar_key") ?? "");
  if (!TUTEUR_AVATAR_KEYS.includes(avatar as (typeof TUTEUR_AVATAR_KEYS)[number])) retour("Avatar invalide.");

  const { data, error } = await createAdminClient()
    .from("ai_agents")
    .update({ avatar_key: avatar })
    .eq("id", id)
    .eq("for_students", true)
    .select("id, name")
    .maybeSingle();
  if (error || !data) retour("L’avatar de ce tuteur n’a pas pu être enregistré.");

  await logAdminAction({
    actorId: acces.userId,
    action: "ai.agent.avatar.updated",
    resourceType: "ai_agents",
    resourceId: id,
    details: { avatar_key: avatar },
  });
  retour(`${data.name} : avatar enregistré.`, true);
}

export async function reglerModelesAdultesScolaires(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const scope = String(formData.get("scope") ?? "");
  const principal = String(formData.get("primary_model") ?? "") || null;
  const secours = String(formData.get("fallback_model") ?? "") || null;
  if (!["standard","premium","special_standard","special_premium"].includes(scope))
    retour("Offre scolaire inconnue.");
  if (principal && secours === principal) retour("Le modèle de secours doit être différent du modèle principal.");
  const admin = createAdminClient();
  const ids = [principal,secours].filter((id): id is string => id !== null);
  if (ids.length) {
    const {data, error} = await admin.from("ai_models").select("id").in("id",ids).eq("enabled",true);
    if (error || data?.length !== ids.length) retour("Choisis seulement des modèles autorisés.");
  }
  const {data,error} = await admin.from("ai_school_adult_models")
    .update({primary_model:principal,fallback_model:secours}).eq("scope",scope).select("scope").maybeSingle();
  if (error || !data) retour("Le réglage scolaire pour les adultes n’a pas pu être enregistré.");
  await logAdminAction({
    actorId:acces.userId, action:"ai.school_adult.models.updated", resourceType:"ai_school_adult_models",
    resourceId:scope, details:{primary_model:principal,fallback_model:secours},
  });
  retour("Modèles des adultes vérifiés enregistrés pour cette offre scolaire.",true);
}

export async function reglerModelesOffre(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const offre = String(formData.get("tier") ?? "");
  const principal = String(formData.get("primary_model") ?? "");
  const secours = String(formData.get("fallback_model") ?? "") || null;
  if (!["gratuit", "standard", "premium"].includes(offre) || !principal) retour("Choisis un modèle principal.");
  if (secours === principal) retour("Le modèle de secours doit être différent du modèle principal.");

  // Les modèles répondant aux élèves doivent être autorisés. Un principal
  // non vérifié pour les mineurs exige un secours marqué minors_verified.
  const ids = [principal, ...(secours ? [secours] : [])];
  const { data: modeles, error: erreurModeles } = await createAdminClient()
    .from("ai_models")
    .select("id, enabled, minors_verified")
    .in("id", ids);
  if (erreurModeles || modeles?.length !== ids.length) retour("Le modèle choisi est introuvable.");
  const modeleBloque = (modeles ?? []).find((m) => !m.enabled);
  if (modeleBloque) retour("Chaque modèle d'une offre élève doit être autorisé.");
  const principalModele = (modeles ?? []).find((m) => m.id === principal);
  const secoursModele = secours ? (modeles ?? []).find((m) => m.id === secours) : null;
  if (principalModele && !principalModele.minors_verified && !secoursModele?.minors_verified) {
    retour("Un modèle réservé aux majeurs doit avoir un modèle de secours vérifié pour les élèves mineurs.");
  }

  const { data, error } = await createAdminClient()
    .from("ai_tier_models")
    .update({ primary_model: principal, fallback_model: secours })
    .eq("tier", offre)
    .select("tier")
    .maybeSingle();
  if (error || !data) retour("Les modèles de cette offre n'ont pas pu être enregistrés.");

  await logAdminAction({
    actorId: acces.userId,
    action: "ai.tier.models.updated",
    resourceType: "ai_tier_models",
    resourceId: offre,
    details: { primary_model: principal, fallback_model: secours },
  });
  retour("Modèles de l'offre enregistrés.", true);
}

export async function reglerModelesAgent(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const id = String(formData.get("id") ?? "");
  const principal = String(formData.get("primary_model") ?? "") || null;
  const secours = String(formData.get("fallback_model") ?? "") || null;
  if (secours && !principal) retour("Choisis d'abord un modèle principal.");
  if (secours && secours === principal) retour("Le modèle de secours doit être différent du modèle principal.");

  // La base refuse un modèle inconnu, et un agent actif sans modèle principal.
  const { data, error } = await createAdminClient()
    .from("ai_agents")
    .update({ primary_model: principal, fallback_model: secours })
    .eq("id", id)
    .eq("for_students", false)
    .select("id, name")
    .maybeSingle();
  if (error || !data) retour("Les modèles de cet agent n'ont pas pu être enregistrés.");

  await logAdminAction({
    actorId: acces.userId,
    action: "ai.agent.models.updated",
    resourceType: "ai_agents",
    resourceId: id,
    details: { primary_model: principal, fallback_model: secours },
  });
  retour(`${data.name} : modèles enregistrés.`, true);
}

export async function reglerReglesAgent(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const id = String(formData.get("id") ?? "");
  const regles = String(formData.get("rules") ?? "").replace(/\r\n/g, "\n").trim();
  if (regles.length > 2000) retour("Les règles ne doivent pas dépasser 2 000 caractères.");

  const { data, error } = await createAdminClient()
    .from("ai_agents")
    .update({ rules: regles })
    .eq("id", id)
    .select("id, name")
    .maybeSingle();
  if (error || !data) retour("Les règles n'ont pas pu être enregistrées.");

  await logAdminAction({
    actorId: acces.userId,
    action: "ai.agent.rules.updated",
    resourceType: "ai_agents",
    resourceId: id,
    details: { rules: regles },
  });
  retour(`${data.name} : règles enregistrées.`, true);
}

export async function reglerModele(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const id = String(formData.get("id") ?? "");
  const nom = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  if (nom.length < 2 || nom.length > 40) retour("Le nom du modèle doit contenir entre 2 et 40 caractères.");
  const autorise = formData.get("enabled") === "on";
  const mineurs = formData.get("minors_verified") === "on";
  const note = String(formData.get("terms_note") ?? "").trim().slice(0, 500);
  if (mineurs && note.length < 10)
    retour("Indique le justificatif et la date confirmant que les conditions acceptent les mineurs. Le lien est facultatif.");

  const { data, error } = await createAdminClient()
    .from("ai_models")
    .update({ name: nom, enabled: autorise, minors_verified: mineurs, terms_note: note || null })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error?.code === "23505") retour("Ce nom est déjà utilisé par un autre modèle.");
  if (error || !data) retour("Le modèle n'a pas pu être enregistré.");

  await logAdminAction({
    actorId: acces.userId,
    action: "ai.model.updated",
    resourceType: "ai_models",
    resourceId: id,
    details: { name: nom, enabled: autorise, minors_verified: mineurs, terms_note: note },
  });
  retour("Modèle enregistré.", true);
}

/** Enregistre l’agent et la mission associés à une offre élève. */
export async function reglerMissionOffre(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const offre = String(formData.get("offre") ?? "");
  const agent = String(formData.get("agent") ?? "");
  const mission = String(formData.get("mission") ?? "").replace(/\r\n?/g, "\n").trim();
  if (!["gratuit", "standard", "premium", "special"].includes(offre)) retour("Abonnement inconnu.");
  if (mission.length < 10 || mission.length > 1000) retour("La tâche doit contenir entre 10 et 1 000 caractères.");

  const admin = createAdminClient();
  const { data: choisi } = await admin
    .from("ai_agents")
    .select("id, name, min_tier, ready, for_students, department")
    .eq("id", agent)
    .maybeSingle();
  if (!choisi?.for_students || !choisi.ready || choisi.department !== "pedagogie") {
    retour("Cet agent ne peut pas s'occuper des élèves.");
  }

  const rang = ["gratuit", "standard", "premium"];
  if (rang.indexOf(choisi.min_tier) > rang.indexOf(offre === "special" ? "gratuit" : offre)) {
    retour(`${choisi.name} est réservé à partir d'une offre plus haute. Changez d'abord ce réglage sur sa fiche.`);
  }

  const { error } = await admin
    .from("ai_missions_offres")
    .update({ agent_id: agent, mission, updated_at: new Date().toISOString() })
    .eq("offre", offre);
  if (error) retour("La tâche n'a pas pu être enregistrée.");

  await logAdminAction({
    actorId: acces.userId,
    action: "ai.mission.updated",
    resourceType: "ai_missions_offres",
    resourceId: offre,
    details: { agent },
  });
  retour("Agent et tâche enregistrés.", true);
}

