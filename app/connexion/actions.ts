"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireIdForfait } from "@/lib/abonnements-affichage";

export async function seConnecter(formData: FormData) {
  const identifiant = String(formData.get("identifiant") ?? "").trim().toLowerCase();
  const motDePasse = String(formData.get("password") ?? "");
  const planId = lireIdForfait(formData.get("plan_id"));
  const suitePlan = planId ? `&plan=${planId}` : "";

  // Un élève peut toujours utiliser son identifiant même après avoir ajouté un email de récupération.
  let email = identifiant;
  if (!identifiant.includes("@")) {
    const admin = createAdminClient();
    const { data: profil } = await admin
      .from("profiles")
      .select("id")
      .eq("role", "student")
      .eq("username", identifiant)
      .maybeSingle();

    if (profil) {
      const { data } = await admin.auth.admin.getUserById(profil.id);
      email = data.user?.email ?? `${identifiant}@${process.env.STUDENT_EMAIL_DOMAIN}`;
    } else {
      // Compatibilité avec les comptes élèves avant application de la migration username.
      email = `${identifiant}@${process.env.STUDENT_EMAIL_DOMAIN}`;
    }
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password: motDePasse,
  });
  if (error || !data.user) {
    redirect(`/connexion?erreur=${encodeURIComponent("Identifiants incorrects.")}${suitePlan}`);
  }

  const { data: profil } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .single();

  const espaceOffres = profil?.role === "student" ? "/eleve/offres" : "/parent/offres";

  if (planId) {
    const { data: forfait } = await supabase
      .from("plans")
      .select("id")
      .eq("id", planId)
      .eq("active", true)
      .in("tier", ["standard", "premium"])
      .maybeSingle();

    if (forfait) {
      if (profil?.role === "parent") redirect(`/parent/offres?plan=${forfait.id}`);
      redirect(`/paiement/choisir?plan=${forfait.id}&retour=${encodeURIComponent(espaceOffres)}`);
    }

    redirect(`${espaceOffres}?erreur=${encodeURIComponent("Le forfait choisi n’est plus disponible. Consulte les forfaits actifs.")}`);
  }

  redirect(profil?.role === "admin" ? "/admin" : profil?.role === "student" ? "/eleve" : "/parent");
}
