"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

function retour(message: string, ok = false): never {
  redirect(`/parent?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function ajouterEnfant(formData: FormData) {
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
  if (motDePasse.length < 6) retour("Mot de passe : 6 caractères minimum.");
  if (!niveau) retour("Choisissez un niveau.");

  // Limite du nombre d'enfants selon l'offre du parent
  const { data: offre } = await supabase.rpc("current_tier", { p_user: user.id });
  const { data: limites } = await supabase
    .from("tier_limits")
    .select("max_children")
    .eq("tier", offre ?? "gratuit")
    .single();
  const { count } = await supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("parent_id", user.id);
  if ((count ?? 0) >= (limites?.max_children ?? 1))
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
    parent_id: user.id,
    level_id: niveau,
  });
  if (erreurProfil) {
    await admin.auth.admin.deleteUser(cree.user!.id);
    retour("Erreur lors de la création du compte de l'enfant.");
  }

  revalidatePath("/parent");
  retour(`Compte créé pour ${nom}. Identifiant : ${identifiant}`, true);
}

export async function lierEnfant(formData: FormData) {
  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (moi?.role !== "parent") retour("Action réservée aux parents.");
  if (!/^[A-Z0-9]{6}$/.test(code)) retour("Code invalide : il contient 6 caractères.");

  // Limite du nombre d'enfants selon l'offre du parent
  const { data: offre } = await supabase.rpc("current_tier", { p_user: user.id });
  const { data: limites } = await supabase
    .from("tier_limits")
    .select("max_children")
    .eq("tier", offre ?? "gratuit")
    .single();
  const { count } = await supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("parent_id", user.id);
  if ((count ?? 0) >= (limites?.max_children ?? 1))
    retour("Vous avez atteint le nombre d'enfants autorisé par votre offre.");

  const admin = createAdminClient();
  const { data: eleve } = await admin
    .from("profiles")
    .select("id, full_name")
    .eq("family_code", code)
    .eq("role", "student")
    .is("parent_id", null)
    .maybeSingle();
  if (!eleve) retour("Code introuvable, ou cet élève est déjà lié à un parent.");

  const { error } = await admin
    .from("profiles")
    .update({ parent_id: user.id })
    .eq("id", eleve.id)
    .is("parent_id", null);
  if (error) retour("Impossible de lier ce compte.");

  revalidatePath("/parent");
  retour(`${eleve.full_name} est maintenant lié à votre compte. Votre abonnement s'applique à son compte.`, true);
}
