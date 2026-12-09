"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function seConnecter(formData: FormData) {
  const identifiant = String(formData.get("identifiant") ?? "").trim().toLowerCase();
  const motDePasse = String(formData.get("password") ?? "");

  // Parent : email. Élève : simple identifiant (converti en adresse interne).
  const email = identifiant.includes("@")
    ? identifiant
    : `${identifiant}@${process.env.STUDENT_EMAIL_DOMAIN}`;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password: motDePasse,
  });
  if (error || !data.user) {
    redirect(`/connexion?erreur=${encodeURIComponent("Identifiants incorrects.")}`);
  }

  const { data: profil } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .single();

  redirect(profil?.role === "admin" ? "/admin" : profil?.role === "student" ? "/eleve" : "/parent");
}
