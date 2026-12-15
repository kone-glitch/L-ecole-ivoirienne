"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { motDePasseActuelValide } from "@/lib/mot-de-passe-actuel";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function changerEmailParent(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) {
    redirect("/parent/parametres?erreur=email");
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: profil } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (profil?.role !== "parent") redirect("/eleve");
  if (user.email?.toLowerCase() === email) {
    redirect("/parent/parametres?erreur=identique");
  }

  // L'email permet de récupérer le compte : le changer demande le mot de passe actuel.
  const verification = await motDePasseActuelValide(supabase, user, String(formData.get("current_password") ?? ""));
  if (verification !== "ok") {
    redirect(`/parent/parametres?erreur=${verification === "trop-essais" ? "trop-essais-email" : "email-mot-de-passe"}`);
  }

  const siteUrl = process.env.SITE_URL || "http://localhost:3000";
  const callback = new URL("/auth/callback", siteUrl);
  callback.searchParams.set("next", "/parent/parametres?etat=confirme");
  const { data, error } = await supabase.auth.updateUser(
    { email },
    { emailRedirectTo: callback.toString() },
  );
  if (error) {
    console.error("[parent-parametres] Changement d'email impossible", error.code);
    redirect("/parent/parametres?erreur=email");
  }
  redirect(data.user?.email?.toLowerCase() === email
    ? "/parent/parametres?etat=confirme"
    : "/parent/parametres?etat=confirmation");
}
export async function changerMotDePasseParent(formData: FormData) {
  const motDePasseActuel = String(formData.get("current_password") ?? "");
  const nouveauMotDePasse = String(formData.get("new_password") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "");

  if (nouveauMotDePasse.length < 8 || nouveauMotDePasse.length > 72) {
    redirect("/parent/parametres?erreur=mot-de-passe");
  }
  if (nouveauMotDePasse !== confirmation) {
    redirect("/parent/parametres?erreur=confirmation");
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
  if (profil?.role !== "parent") redirect("/eleve");
  const verification = await motDePasseActuelValide(supabase, user, motDePasseActuel);
  if (verification !== "ok") {
    redirect(`/parent/parametres?erreur=${verification === "trop-essais" ? "trop-essais" : "mot-de-passe-actuel"}`);
  }

  const { error } = await supabase.auth.updateUser({ password: nouveauMotDePasse });
  if (error) {
    console.error("[parent-parametres] Changement de mot de passe impossible", error.code);
    redirect("/parent/parametres?erreur=mot-de-passe");
  }

  redirect("/parent/parametres?etat=mot-de-passe");
}
