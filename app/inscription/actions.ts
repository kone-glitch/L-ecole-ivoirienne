"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireIdForfait } from "@/lib/abonnements-affichage";
import { normaliserTelephone } from "@/lib/telephone";
import { smsActif } from "@/lib/sms";
import { parrainDeLInscription } from "@/lib/parrainage";

function echec(message: string, planId: number | null): never {
  const suitePlan = planId ? `&plan=${planId}` : "";
  redirect(`/inscription?erreur=${encodeURIComponent(message)}${suitePlan}`);
}

export async function inscrireParent(formData: FormData) {
  const planId = lireIdForfait(formData.get("plan_id"));
  const nom = String(formData.get("full_name") ?? "").trim();
  const telephone = normaliserTelephone(String(formData.get("phone") ?? ""));
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const motDePasse = String(formData.get("password") ?? "");

  if (!nom || !email) echec("Nom, téléphone et email sont obligatoires.", planId);
  if (!telephone) echec("Écris un numéro ivoirien à 10 chiffres, par exemple 07 00 00 00 00.", planId);
  if (motDePasse.length < 8) echec("Le mot de passe doit contenir au moins 8 caractères.", planId);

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

  const callback = new URL("/auth/callback", process.env.SITE_URL || "http://localhost:3000");
  callback.searchParams.set("next", planId ? `/parent/offres?plan=${planId}` : "/parent");
  const { data, error } = await supabase.auth.signUp({
    email,
    password: motDePasse,
    options: { emailRedirectTo: callback.toString() },
  });
  if (error || !data.user) echec("Inscription impossible. Cet email est peut-être déjà utilisé.", planId);

  // Le profil est créé côté serveur
  const admin = createAdminClient();
  const { error: erreurProfil } = await admin
    .from("profiles")
    .insert({
      id: data.user!.id,
      role: "parent",
      full_name: nom,
      phone: telephone,
      referred_by: await parrainDeLInscription(telephone),
    });

  if (erreurProfil) {
    await admin.auth.admin.deleteUser(data.user!.id);
    echec("Ce numéro de téléphone est déjà utilisé, ou une erreur est survenue.", planId);
  }

  if (data.session && smsActif()) {
    const suite = planId ? `/parent/offres?plan=${planId}` : "/parent";
    redirect(`/verifier-telephone?suite=${encodeURIComponent(suite)}`);
  }

  if (planId) {
    if (data.session) {
      redirect(`/parent/offres?plan=${planId}`);
    }
    redirect(`/inscription?succes=confirmation&plan=${planId}`);
  }

  if (data.session) redirect("/parent");
  redirect("/inscription?succes=confirmation");
}
