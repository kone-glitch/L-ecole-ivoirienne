"use server";

import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { lireIdForfait } from "@/lib/abonnements-affichage";
import { sessionDeRecuperation } from "@/lib/session-recente";

function versErreur(code: string, planId: number | null): never {
  const queryPlan = planId ? `&plan=${planId}` : "";
  redirect(`/reinitialiser-mot-de-passe?erreur=${code}${queryPlan}`);
}

export async function definirNouveauMotDePasse(formData: FormData) {
  const planId = lireIdForfait(formData.get("plan_id"));
  const motDePasse = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "");

  if (motDePasse.length < 8 || motDePasse.length > 72) versErreur("longueur", planId);
  if (motDePasse !== confirmation) versErreur("confirmation", planId);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/mot-de-passe-oublie?erreur=lien${planId ? `&plan=${planId}` : ""}`);

  // Réservé aux personnes passées par un lien ou un code de récupération. Une simple session ouverte
  // ne suffit pas : le changement se fait alors dans les paramètres, avec le mot de passe actuel.
  const { data: { session } } = await supabase.auth.getSession();
  if (!sessionDeRecuperation(session?.access_token)) {
    redirect(`/mot-de-passe-oublie?erreur=lien${planId ? `&plan=${planId}` : ""}`);
  }

  // La récupération par courriel ne permet pas de réinitialiser un compte administrateur.
  const { data: profil, error: erreurProfil } = await createAdminClient()
    .from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (erreurProfil || !profil || profil.role === "admin") versErreur("mise-a-jour", planId);

  const { error } = await supabase.auth.updateUser({ password: motDePasse });
  if (error) versErreur("mise-a-jour", planId);

  await supabase.auth.signOut();
  redirect(`/connexion?succes=mot-de-passe${planId ? `&plan=${planId}` : ""}`);
}
