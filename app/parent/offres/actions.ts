"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const RETOURS = ["/parent/offres", "/eleve/offres"];

export async function commander(formData: FormData) {
  const planId = Number(formData.get("plan_id"));
  let retour = String(formData.get("retour") ?? "/parent/offres");
  if (!RETOURS.includes(retour)) retour = "/parent/offres";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: plan } = await supabase
    .from("plans")
    .select("id")
    .eq("id", planId)
    .eq("active", true)
    .single();
  if (!plan) redirect(`${retour}?erreur=${encodeURIComponent("Offre introuvable.")}`);

  // Le paiement en ligne sera branché ici
  redirect(
    `${retour}?info=${encodeURIComponent("Le paiement en ligne sera activé très bientôt. Reviens dans quelques jours.")}`
  );
}
