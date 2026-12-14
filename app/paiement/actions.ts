"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  confirmerSessionSasPay,
  creerSessionSasPay,
  lireUrlCheckoutSasPay,
  modeSasPay,
  saspayEstConfigure,
  variablesSasPayManquantes,
} from "@/lib/saspay";
import { lireIdForfait } from "@/lib/abonnements-affichage";

export async function payer(formData: FormData) {
  const planId = lireIdForfait(formData.get("plan_id"));
  const studentIdParam = String(formData.get("student_id") ?? "").trim();
  const prenom = String(formData.get("first_name") ?? "").trim();
  const nom = String(formData.get("last_name") ?? "").trim();
  let retour = "/parent/offres";
  let studentId = "";

  function echec(message: string): never {
    const plan = planId ? `plan=${planId}&` : "";
    const beneficiaire = studentId ? `&student_id=${encodeURIComponent(studentId)}` : "";
    redirect(`/paiement/choisir?${plan}retour=${encodeURIComponent(retour)}${beneficiaire}&erreur=${encodeURIComponent(message)}`);
  }

  if (!planId) echec("Le forfait choisi est invalide.");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/connexion?plan=${planId}`);
  const emailClient = user.email;
  if (!emailClient) echec("Ajoute une adresse email à ton compte avant le paiement.");

  const { data: profil } = await supabase
    .from("profiles")
    .select("role, full_name")
    .eq("id", user.id)
    .maybeSingle();
  if (profil?.role === "parent") {
    const { data: enfant } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", studentIdParam)
      .eq("parent_id", user.id)
      .eq("role", "student")
      .maybeSingle();
    if (!enfant) echec("Choisis un enfant lié à ton compte parent.");
    studentId = enfant.id;
    retour = "/parent/offres";
  } else if (profil?.role === "student") {
    studentId = user.id;
    retour = "/eleve/offres";
  } else {
    redirect("/connexion");
  }
  const nomPayeur = [prenom, nom].filter(Boolean).join(" ")
    || profil?.full_name?.trim()
    || emailClient.split("@")[0]
    || "Client";

  const { data: plan } = await supabase
    .from("plans")
    .select("id, price_xof")
    .eq("id", planId)
    .eq("active", true)
    .in("tier", ["standard", "premium"])
    .maybeSingle();
  if (!plan) echec("Offre introuvable.");

  const mode = modeSasPay();
  if (!mode || !saspayEstConfigure()) {
    const manquantes = variablesSasPayManquantes();
    console.error("[paiement] Configuration SasPay incomplète", manquantes.join(", ") || "SASPAY_MODE");
    echec(`Paiement désactivé : configure dans Vercel ${manquantes.join(", ") || "SASPAY_MODE"}, puis redéploie.`);
  }
  const fournisseur = mode === "sandbox" ? "saspay_sandbox" : "saspay";
  const admin = createAdminClient();

  const { count, error: erreurAttentes } = await admin
    .from("payments")
    .select("id", { count: "exact", head: true })
    .eq("parent_id", user.id)
    .eq("provider", fournisseur)
    .eq("status", "pending")
    .gte("created_at", new Date(Date.now() - 3600000).toISOString());
  if (erreurAttentes) echec("Impossible de vérifier les paiements en attente. Réessaie plus tard.");
  if ((count ?? 0) >= 5) echec("Trop de paiements en attente. Réessaie dans une heure.");

  const { data: paiementEnCours, error: erreurPaiementEnCours } = await admin
    .from("payments")
    .select("id, plan_id, student_id, provider_ref")
    .eq("parent_id", user.id)
    .eq("provider", fournisseur)
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (erreurPaiementEnCours) echec("Impossible de vérifier le paiement déjà commencé.");
  if (paiementEnCours) {
    if (paiementEnCours.plan_id !== plan.id || paiementEnCours.student_id !== studentId || !paiementEnCours.provider_ref) {
      echec("Un autre paiement SasPay est déjà en attente. Termine-le ou vérifie son statut avant d'en créer un nouveau.");
    }
    try {
      const facture = await confirmerSessionSasPay(paiementEnCours.provider_ref, paiementEnCours.id);
      if (facture.status === "success" && mode === "production") {
        const { error } = await admin.rpc("process_saspay_payment_webhook", {
          p_provider_ref: facture.sessionId,
          p_payment_id: facture.paymentId,
          p_amount_xof: facture.amount,
          p_status: "SUCCESS",
        });
        if (error) throw new Error("SASPAY_ACTIVATION_IMPOSSIBLE");
        redirect(`/paiement/retour?p=${paiementEnCours.id}`);
      }
      if (facture.status === "success") {
        redirect(`/paiement/retour?p=${paiementEnCours.id}`);
      }
      if (facture.status === "failed") {
        await admin.rpc("fail_payment", { p_payment: paiementEnCours.id });
      } else {
        redirect(await lireUrlCheckoutSasPay(paiementEnCours.provider_ref, paiementEnCours.id));
      }
    } catch (error) {
      if (error && typeof error === "object" && "digest" in error) throw error;
      echec("Le paiement déjà commencé n'a pas pu être vérifié. Réessaie après quelques instants.");
    }
  }

  const { data: paiement, error } = await admin
    .from("payments")
    .insert({
      parent_id: user.id,
      student_id: studentId,
      payment_method: "saspay_checkout",
      plan_id: plan.id,
      provider: fournisseur,
      amount_xof: plan.price_xof,
      status: "pending",
    })
    .select("id")
    .single();
  if (error || !paiement) echec("Impossible de démarrer le paiement.");

  try {
    const session = await creerSessionSasPay({
      paymentId: paiement.id,
      amount: plan.price_xof,
      customerName: nomPayeur,
      customerEmail: emailClient,
    });
    const { data: referenceEnregistree, error: erreurReference } = await admin
      .from("payments")
      .update({ provider_ref: session.sessionId })
      .eq("id", paiement.id)
      .eq("parent_id", user.id)
      .select("id")
      .maybeSingle();
    if (erreurReference || !referenceEnregistree) throw new Error("SASPAY_REFERENCE_NON_ENREGISTREE");
    redirect(session.checkoutUrl);
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error) throw error;
    await admin.rpc("fail_payment", { p_payment: paiement.id });
    const code = error instanceof Error ? error.message : "ERREUR";
    console.error("[paiement] Création de session SasPay impossible", code);
    echec(
      code === "SASPAY_NON_CONFIGURE"
        ? `Configuration SasPay incomplète : ${variablesSasPayManquantes().join(", ") || "vérifie les réglages Vercel"}.`
        : code === "SASPAY_CLE_MODE_INVALIDE"
        ? "La clé SasPay ne correspond pas au mode sandbox ou production configuré."
        : code === "SASPAY_HTTP_401" || code === "SASPAY_HTTP_403"
          ? "SasPay a refusé l'accès. Vérifie le KYC du marchand et le droit PAYIN de la clé API."
          : code === "SASPAY_REFERENCE_NON_ENREGISTREE"
            ? "Le suivi du paiement n’a pas pu être enregistré. Aucun lien de paiement n’a été ouvert."
            : code.startsWith("SASPAY_HTTP_")
              ? "SasPay a refusé la demande. Vérifie le compte, le montant et les moyens activés."
              : "Le paiement n'a pas pu démarrer. Réessaie dans quelques instants."
    );
  }
}
