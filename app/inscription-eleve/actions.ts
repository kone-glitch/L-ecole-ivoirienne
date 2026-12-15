"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireIdForfait } from "@/lib/abonnements-affichage";
import { creerCompteEleve, lireIdentite } from "@/lib/compte-eleve";
import { smsActif } from "@/lib/sms";

function echec(message: string, planId: number | null): never {
  const suitePlan = planId ? `&plan=${planId}` : "";
  redirect(`/inscription-eleve?erreur=${encodeURIComponent(message)}${suitePlan}`);
}

export async function inscrireEleve(formData: FormData) {
  const planId = lireIdForfait(formData.get("plan_id"));
  const niveau = Number(formData.get("level_id"));
  const identite = lireIdentite(formData);
  if (!identite.ok) echec(identite.erreur, planId);
  if (!niveau) echec("Choisis ton niveau ou ta série.", planId);

  const supabase = await createClient();
  if (planId) {
    const { data: forfait } = await supabase
      .from("plans")
      .select("id")
      .eq("id", planId)
      .eq("active", true)
      .in("tier", ["standard", "premium"])
      .maybeSingle();
    if (!forfait) echec("Le forfait choisi n’est plus disponible. Consulte les forfaits actifs.", null);
  }

  const admin = createAdminClient();
  const { data: niveauValide } = await admin
    .from("levels")
    .select("id")
    .eq("id", niveau)
    .eq("is_open", true)
    .maybeSingle();
  if (!niveauValide) echec("Cette classe n’est pas ouverte aux inscriptions.", planId);

  const compte = await creerCompteEleve(identite, niveau, formData.get("code_parrain"));
  if (!compte.ok) echec(compte.erreur, planId);

  const { error: erreurConnexion } = await supabase.auth.signInWithPassword({
    email: compte.email,
    password: identite.motDePasse,
  });
  if (erreurConnexion) redirect(planId ? `/connexion?plan=${planId}` : "/connexion");
  if (smsActif()) {
    const suite = planId
      ? `/paiement/choisir?plan=${planId}&retour=${encodeURIComponent("/eleve/offres")}`
      : "/eleve";
    redirect(`/verifier-telephone?suite=${encodeURIComponent(suite)}`);
  }
  if (planId) {
    redirect(`/paiement/choisir?plan=${planId}&retour=${encodeURIComponent("/eleve/offres")}`);
  }
  redirect("/eleve");
}
