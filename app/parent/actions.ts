"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireIdForfait } from "@/lib/abonnements-affichage";

function retour(message: string, ok = false, planId: number | null = null): never {
  const plan = planId ? `&plan=${planId}` : "";
  redirect(`/parent?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}${plan}`);
}

async function limiteEnfants(parentId: string) {
  const admin = createAdminClient();
  const { data: enfants } = await admin
    .from("profiles")
    .select("id")
    .eq("parent_id", parentId)
    .eq("role", "student");
  const comptes = [parentId, ...(enfants ?? []).map((enfant) => enfant.id)];
  const { data: abonnements } = await admin
    .from("subscriptions")
    .select("parent_id, tier, starts_at, ends_at")
    .in("parent_id", comptes)
    .eq("status", "active");
  const rang: Record<string, number> = { gratuit: 0, standard: 1, premium: 2 };
  const maintenant = Date.now();
  const meilleureOffre = (abonnements ?? [])
    .filter((abonnement) => new Date(abonnement.starts_at).getTime() <= maintenant && new Date(abonnement.ends_at).getTime() > maintenant)
    .reduce((meilleure, abonnement) =>
      (rang[abonnement.tier] ?? 0) > (rang[meilleure] ?? 0) ? abonnement.tier : meilleure,
      "gratuit",
    );
  const { data: limites } = await admin
    .from("tier_limits")
    .select("max_children")
    .eq("tier", meilleureOffre)
    .maybeSingle();
  return limites?.max_children ?? 1;
}

export async function ajouterEnfant(formData: FormData) {
  const planId = lireIdForfait(formData.get("plan_id"));
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (moi?.role !== "parent") retour("Action réservée aux parents.");

  const nom = String(formData.get("full_name") ?? "").trim();
  const identifiant = String(formData.get("username") ?? "").trim().toLowerCase();
  const motDePasse = String(formData.get("password") ?? "");
  const niveau = Number(formData.get("level_id"));

  if (!nom) retour("Le nom de l'enfant est obligatoire.");
  if (!/^[a-z0-9._-]{3,30}$/.test(identifiant))
    retour("Identifiant : 3 à 30 caractères (lettres minuscules, chiffres, point, tiret).");
  if (motDePasse.length < 8 || motDePasse.length > 72)
    retour("Mot de passe : entre 8 et 72 caractères.");
  if (!niveau) retour("Choisissez un niveau.");

  // La capacité de la famille suit sa meilleure offre active, même si celle-ci
  // est achetée pour un enfant précis.
  const maxEnfants = await limiteEnfants(user.id);
  const { count } = await supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("parent_id", user.id);
  if ((count ?? 0) >= maxEnfants)
    retour("Vous avez atteint le nombre d'enfants autorisé par votre offre.");

  const admin = createAdminClient();
  const email = `${identifiant}@${process.env.STUDENT_EMAIL_DOMAIN}`;

  const { data: cree, error } = await admin.auth.admin.createUser({
    email,
    password: motDePasse,
    email_confirm: true,
  });
  if (error || !cree.user) retour("Cet identifiant est déjà utilisé. Essayez-en un autre.");

  const { error: erreurProfil } = await admin.from("profiles").insert({
    id: cree.user!.id,
    role: "student",
    full_name: nom,
    username: identifiant,
    parent_id: user.id,
    level_id: niveau,
  });
  if (erreurProfil) {
    await admin.auth.admin.deleteUser(cree.user!.id);
    retour("Erreur lors de la création du compte de l'enfant.");
  }

  revalidatePath("/parent");
  retour(`Compte créé pour ${nom}. Identifiant : ${identifiant}`, true, planId);
}

export async function lierEnfant(formData: FormData) {
  const planId = lireIdForfait(formData.get("plan_id"));
  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (moi?.role !== "parent") retour("Action réservée aux parents.");
  if (!/^[A-Z0-9]{6}$/.test(code)) retour("Code invalide : il contient 6 caractères.");

  // Une offre enfant peut aussi augmenter la capacité de liaison familiale.
  const maxEnfants = await limiteEnfants(user.id);
  const { count } = await supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("parent_id", user.id);
  if ((count ?? 0) >= maxEnfants)
    retour("Vous avez atteint le nombre d'enfants autorisé par votre offre.");

  const admin = createAdminClient();

  // Limite des essais : 5 codes faux par heure et par parent, et un plafond global
  // contre les essais répartis sur plusieurs comptes.
  const ilYaUneHeure = new Date(Date.now() - 3_600_000).toISOString();
  const [{ count: ratesParent, error: e1 }, { count: ratesTotal, error: e2 }] = await Promise.all([
    admin.from("family_link_attempts").select("id", { count: "exact", head: true })
      .eq("parent_id", user.id).eq("success", false).gte("created_at", ilYaUneHeure),
    admin.from("family_link_attempts").select("id", { count: "exact", head: true })
      .eq("success", false).gte("created_at", ilYaUneHeure),
  ]);
  if (e1 || e2) retour("La liaison est momentanément indisponible. Réessayez dans quelques minutes.");
  if ((ratesParent ?? 0) >= 5)
    retour("Trop de codes incorrects. Par sécurité, réessayez dans une heure, avec le code affiché dans l'espace de votre enfant.");
  if ((ratesTotal ?? 0) >= 300)
    retour("La liaison est momentanément limitée. Réessayez un peu plus tard.");

  const { data: eleve } = await admin
    .from("profiles")
    .select("id, full_name")
    .eq("family_code", code)
    .eq("role", "student")
    .is("parent_id", null)
    .maybeSingle();
  if (!eleve) {
    await admin.from("family_link_attempts").insert({ parent_id: user.id, success: false });
    const restants = Math.max(0, 4 - (ratesParent ?? 0));
    retour(
      "Code introuvable, ou cet élève est déjà lié à un parent." +
        (restants > 0 ? ` Il vous reste ${restants} essai${restants > 1 ? "s" : ""} cette heure-ci.` : " Réessayez dans une heure."),
    );
  }

  const { error } = await admin
    .from("profiles")
    .update({ parent_id: user.id })
    .eq("id", eleve.id)
    .is("parent_id", null);
  if (error) retour("Impossible de lier ce compte.");
  await admin.from("family_link_attempts").insert({ parent_id: user.id, success: true });

  revalidatePath("/parent");
  retour(`${eleve.full_name} est maintenant lié à votre compte. Choisissez son offre depuis sa fiche dans l'espace parent.`, true, planId);
}

export async function reinitialiserMotDePasseEnfant(formData: FormData) {
  const studentId = String(formData.get("student_id") ?? "").trim();
  const motDePasse = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "");

  if (!studentId) retour("Compte élève introuvable.");
  if (motDePasse.length < 8 || motDePasse.length > 72)
    retour("Le nouveau mot de passe doit contenir entre 8 et 72 caractères.");
  if (motDePasse.length > 72) retour("Le nouveau mot de passe est trop long.");
  if (motDePasse !== confirmation) retour("Les deux mots de passe ne correspondent pas.");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (moi?.role !== "parent") retour("Action réservée aux parents.");

  const { data: enfant } = await supabase
    .from("profiles")
    .select("id, full_name")
    .eq("id", studentId)
    .eq("parent_id", user.id)
    .eq("role", "student")
    .maybeSingle();
  if (!enfant) retour("Cet élève n’est pas lié à ton compte.");

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(studentId, { password: motDePasse });
  if (error) retour("Impossible de modifier le mot de passe. Réessaie.");

  revalidatePath("/parent");
  retour(`Le mot de passe de ${enfant.full_name} a été modifié. Communique-le directement à ton enfant.`, true);
}
