"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { lireIdForfait } from "@/lib/abonnements-affichage";

export async function commander(formData: FormData) {
  const planId = lireIdForfait(formData.get("plan_id"));
  const studentId = String(formData.get("student_id") ?? "").trim();

  if (!planId) {
    redirect("/parent/offres?erreur=Forfait%20invalide.");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/connexion?plan=${planId}`);

  const { data: profil } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  let beneficiaireId: string;
  let retour: string;
  if (profil?.role === "parent") {
    const { data: enfant } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", studentId)
      .eq("parent_id", user.id)
      .eq("role", "student")
      .maybeSingle();
    if (!enfant) redirect("/parent/offres?erreur=Choisis%20un%20enfant%20li%C3%A9%20%C3%A0%20ton%20compte.");
    beneficiaireId = enfant.id;
    retour = "/parent/offres";
  } else if (profil?.role === "student") {
    beneficiaireId = user.id;
    retour = "/eleve/offres";
  } else {
    redirect("/connexion");
  }

  const { data: plan } = await supabase
    .from("plans")
    .select("id, tier")
    .eq("id", planId)
    .eq("active", true)
    .in("tier", ["standard", "premium"])
    .maybeSingle();
  if (!plan) redirect(`${retour}?erreur=${encodeURIComponent("Offre introuvable.")}`);

  redirect(
    `/paiement/choisir?plan=${plan.id}&retour=${encodeURIComponent(retour)}&student_id=${encodeURIComponent(beneficiaireId)}`,
  );
}
