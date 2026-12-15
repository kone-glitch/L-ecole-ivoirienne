"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireIdForfait } from "@/lib/abonnements-affichage";
import { normaliserTelephone } from "@/lib/telephone";
import { numeroDAdministrateur, numeroRetenu, oublierNumero, retenirNumero, smsActif, versE164 } from "@/lib/sms";
import { adresseVisiteur, essaiAutorise } from "@/lib/limites";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function demanderReinitialisation(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const planId = lireIdForfait(formData.get("plan_id"));
  const queryPlan = planId ? `&plan=${planId}` : "";

  if (email.length > 254 || !EMAIL.test(email)) {
    redirect(`/mot-de-passe-oublie?erreur=email${planId ? `&plan=${planId}` : ""}`);
  }

  // Au-delà de la limite, même réponse que d'habitude : rien n'est révélé et aucun email ne part.
  if (
    !(await essaiAutorise("lienAdresse", await adresseVisiteur())) ||
    !(await essaiAutorise("lienParEmail", email))
  ) {
    redirect(`/mot-de-passe-oublie?etat=envoye${queryPlan}`);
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

/** Récupération par SMS : un code envoyé au numéro vérifié ouvre la page « nouveau mot de passe ». */
export async function demanderCodeSms(formData: FormData) {
  const planId = lireIdForfait(formData.get("plan_id"));
  const queryPlan = planId ? `&plan=${planId}` : "";
  if (!smsActif()) redirect(`/mot-de-passe-oublie?erreur=sms-indisponible${queryPlan}`);

  const national = normaliserTelephone(String(formData.get("phone") ?? ""));
  if (!national) redirect(`/mot-de-passe-oublie?mode=sms&erreur=numero${queryPlan}`);

  const envoiPermis =
    (await essaiAutorise("smsAdresse", await adresseVisiteur())) &&
    (await essaiAutorise("smsNumero", national!));

  // Jamais d'ouverture de session par SMS pour un compte administrateur.
  if (envoiPermis && !(await numeroDAdministrateur(national!))) {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithOtp({
      phone: versE164(national!),
      options: { shouldCreateUser: false },
    });
    // Numéro inconnu ou non vérifié : même réponse, pour ne pas révéler les comptes.
    if (error && error.code !== "otp_disabled" && error.status !== 422 && error.status !== 400) {
      console.error("[mot-de-passe-oublie] Envoi du SMS impossible", error.code);
    }
  }
  await retenirNumero(national!);
  redirect(`/mot-de-passe-oublie?mode=sms&etat=code${queryPlan}`);
}

export async function verifierCodeSms(formData: FormData) {
  const planId = lireIdForfait(formData.get("plan_id"));
  const queryPlan = planId ? `&plan=${planId}` : "";
  const code = String(formData.get("code") ?? "").replace(/\D/g, "");
  const national = await numeroRetenu();
  if (!smsActif() || !national) redirect(`/mot-de-passe-oublie?mode=sms${queryPlan}`);
  if (code.length !== 6) redirect(`/mot-de-passe-oublie?mode=sms&etat=code&erreur=code${queryPlan}`);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ phone: versE164(national!), token: code, type: "sms" });
  if (error || !data.user) redirect(`/mot-de-passe-oublie?mode=sms&etat=code&erreur=code${queryPlan}`);

  const { data: profil } = await supabase.from("profiles").select("role").eq("id", data.user!.id).maybeSingle();
  if (profil?.role !== "student" && profil?.role !== "parent") {
    await supabase.auth.signOut();
    redirect(`/mot-de-passe-oublie?mode=sms&etat=code&erreur=code${queryPlan}`);
  }

  await oublierNumero();
  redirect(planId ? `/reinitialiser-mot-de-passe?plan=${planId}` : "/reinitialiser-mot-de-passe");
}
