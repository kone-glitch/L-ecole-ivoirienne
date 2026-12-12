"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireIdForfait } from "@/lib/abonnements-affichage";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function demanderReinitialisation(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const planId = lireIdForfait(formData.get("plan_id"));
  const queryPlan = planId ? `&plan=${planId}` : "";

  if (email.length > 254 || !EMAIL.test(email)) {
    redirect(`/mot-de-passe-oublie?erreur=email${planId ? `&plan=${planId}` : ""}`);
  }

  const siteUrl = process.env.SITE_URL || "http://localhost:3000";
  const callback = new URL("/auth/callback", siteUrl);
  const destination = planId
    ? `/reinitialiser-mot-de-passe?plan=${planId}`
    : "/reinitialiser-mot-de-passe";
  callback.searchParams.set("next", destination);

  const admin = createAdminClient();
  const { data: estAdministrateur, error: erreurVerification } = await admin.rpc(
    "is_admin_auth_email",
    { p_email: email },
  );

  if (erreurVerification) {
    // Échec fermé : ne pas envoyer de lien si le rôle ne peut pas être vérifié.
    console.error("[mot-de-passe-oublie] Vérification du rôle impossible", erreurVerification.code);
  } else if (!estAdministrateur) {
    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: callback.toString(),
    });

    if (error) {
      console.error("[mot-de-passe-oublie] Envoi du lien impossible", error.code);
    }
  }

  // Même réponse pour une adresse existante ou non afin de ne pas révéler les comptes inscrits.
  redirect(`/mot-de-passe-oublie?etat=envoye${queryPlan}`);
}
