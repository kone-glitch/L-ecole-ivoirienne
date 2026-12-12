"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { lireIdForfait } from "@/lib/abonnements-affichage";

function versErreur(code: string, planId: number | null): never {
  const queryPlan = planId ? `&plan=${planId}` : "";
  redirect(`/reinitialiser-mot-de-passe?erreur=${code}${queryPlan}`);
}

export async function definirNouveauMotDePasse(formData: FormData) {
  const planId = lireIdForfait(formData.get("plan_id"));
  const motDePasse = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "");

  if (motDePasse.length < 8) versErreur("longueur", planId);
  if (motDePasse !== confirmation) versErreur("confirmation", planId);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/mot-de-passe-oublie?erreur=lien${planId ? `&plan=${planId}` : ""}`);

  const { error } = await supabase.auth.updateUser({ password: motDePasse });
  if (error) versErreur("mise-a-jour", planId);

  await supabase.auth.signOut();
  redirect(`/connexion?succes=mot-de-passe${planId ? `&plan=${planId}` : ""}`);
}
