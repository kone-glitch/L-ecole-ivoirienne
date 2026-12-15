"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { motDePasseActuelValide } from "@/lib/mot-de-passe-actuel";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function changerEmailRecuperation(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) {
    redirect("/eleve/parametres?erreur=email");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: profil } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (profil?.role !== "student") redirect("/parent");

  const domaineInterne = process.env.STUDENT_EMAIL_DOMAIN?.trim().toLowerCase();
  if (domaineInterne && email.endsWith(`@${domaineInterne}`)) {
    redirect("/eleve/parametres?erreur=email");
  }
  if (user.email?.toLowerCase() === email) {
    redirect("/eleve/parametres?erreur=identique");
  }

  // L'email permet de récupérer le compte : le changer demande le mot de passe actuel.
  const verification = await motDePasseActuelValide(supabase, user, String(formData.get("current_password") ?? ""));
  if (verification !== "ok") {
    redirect(`/eleve/parametres?erreur=${verification === "trop-essais" ? "trop-essais-email" : "email-mot-de-passe"}`);
  }

  const siteUrl = process.env.SITE_URL || "http://localhost:3000";
  const callback = new URL("/auth/callback", siteUrl);
  callback.searchParams.set("next", "/eleve/parametres?etat=confirme");

  const { data, error } = await supabase.auth.updateUser(
    { email },
    { emailRedirectTo: callback.toString() },
  );

  if (error) {
    console.error("[eleve-parametres] Changement d'email impossible", error.code);
    redirect("/eleve/parametres?erreur=email");
  }

  if (data.user?.email?.toLowerCase() === email) {
    redirect("/eleve/parametres?etat=confirme");
  }

  redirect("/eleve/parametres?etat=confirmation");
}

export async function changerMotDePasse(formData: FormData) {
  const motDePasseActuel = String(formData.get("current_password") ?? "");
  const nouveauMotDePasse = String(formData.get("new_password") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "");

  if (nouveauMotDePasse.length < 8 || nouveauMotDePasse.length > 72) {
    redirect("/eleve/parametres?erreur=mot-de-passe");
  }
  if (nouveauMotDePasse !== confirmation) {
    redirect("/eleve/parametres?erreur=confirmation");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: profil } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (profil?.role !== "student") redirect("/parent");
  const verification = await motDePasseActuelValide(supabase, user, motDePasseActuel);
  if (verification !== "ok") {
    redirect(`/eleve/parametres?erreur=${verification === "trop-essais" ? "trop-essais" : "mot-de-passe-actuel"}`);
  }

  const { error } = await supabase.auth.updateUser({ password: nouveauMotDePasse });
  if (error) {
    console.error("[eleve-parametres] Changement de mot de passe impossible", error.code);
    redirect("/eleve/parametres?erreur=mot-de-passe");
  }

  redirect("/eleve/parametres?etat=mot-de-passe");
}
