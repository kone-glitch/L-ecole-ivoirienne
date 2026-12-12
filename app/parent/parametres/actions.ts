"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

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
  if (!motDePasseActuel || !user.email) {
    redirect("/parent/parametres?erreur=mot-de-passe-actuel");
  }

  const { data: reauthentification, error: erreurConnexion } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: motDePasseActuel,
  });
  if (erreurConnexion || reauthentification.user?.id !== user.id) {
    redirect("/parent/parametres?erreur=mot-de-passe-actuel");
  }

  const { error } = await supabase.auth.updateUser({ password: nouveauMotDePasse });
  if (error) {
    console.error("[parent-parametres] Changement de mot de passe impossible", error.code);
    redirect("/parent/parametres?erreur=mot-de-passe");
  }

  redirect("/parent/parametres?etat=mot-de-passe");
}
