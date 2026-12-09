"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { creerDemande } from "@/lib/jeko";

const RETOURS = ["/parent/offres", "/eleve/offres"];
const METHODES = ["wave", "orange"];

export async function payer(formData: FormData) {
  const planId = Number(formData.get("plan_id"));
  const methode = String(formData.get("methode") ?? "");
  let retour = String(formData.get("retour") ?? "/parent/offres");
  if (!RETOURS.includes(retour)) retour = "/parent/offres";

  function echec(message: string): never {
    redirect(`${retour}?erreur=${encodeURIComponent(message)}`);
  }

  if (!METHODES.includes(methode)) echec("Choisis un moyen de paiement.");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: plan } = await supabase
    .from("plans")
    .select("id, price_xof")
    .eq("id", planId)
    .eq("active", true)
    .single();
  if (!plan) echec("Offre introuvable.");

  const admin = createAdminClient();
  const { count } = await admin
    .from("payments")
    .select("id", { count: "exact", head: true })
    .eq("parent_id", user.id)
    .eq("status", "pending")
    .gte("created_at", new Date(Date.now() - 3600000).toISOString());
  if ((count ?? 0) >= 5) echec("Trop de paiements en attente. Réessaie dans une heure.");

  const { data: paiement, error } = await admin
    .from("payments")
    .insert({
      parent_id: user.id,
      plan_id: plan.id,
      provider: "jeko",
      amount_xof: plan.price_xof,
      status: "pending",
    })
    .select("id")
    .single();
  if (error || !paiement) echec("Impossible de démarrer le paiement.");

  const site = process.env.SITE_URL || "http://localhost:3000";
  let adresse = "";
  try {
    const demande = await creerDemande({
      montantFcfa: plan.price_xof,
      reference: paiement.id,
      methode: methode as "wave" | "orange",
      urlSucces: `${site}/paiement/retour?p=${paiement.id}`,
      urlEchec: `${site}/paiement/retour?p=${paiement.id}&echec=1`,
    });
    if (!demande.id || !demande.redirectUrl) throw new Error("REPONSE_INCOMPLETE");
    await admin.from("payments").update({ provider_ref: demande.id }).eq("id", paiement.id);
    adresse = demande.redirectUrl;
  } catch (e) {
    await admin.rpc("fail_payment", { p_payment: paiement.id });
    const code = e instanceof Error ? e.message : "ERREUR";
    echec(
      code === "JEKO_NON_CONFIGURE"
        ? "Le paiement n'est pas encore configuré."
        : `Le paiement n'a pas pu démarrer (${code.slice(0, 200)}).`
    );
  }
  redirect(adresse);
}
