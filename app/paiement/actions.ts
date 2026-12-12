"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { creerDemande, creerLienPaiement, type MethodeJeko } from "@/lib/jeko";
import { lireIdForfait } from "@/lib/abonnements-affichage";

const METHODES: MethodeJeko[] = ["wave", "orange", "mtn", "moov", "djamo"];

export async function payer(formData: FormData) {
  const planId = lireIdForfait(formData.get("plan_id"));
  const methode = String(formData.get("methode") ?? "");
  const studentIdParam = String(formData.get("student_id") ?? "").trim();
  let retour = "/parent/offres";
  let studentId = "";

  function echec(message: string): never {
    const plan = planId ? `plan=${planId}&` : "";
    const beneficiaire = studentId ? `&student_id=${encodeURIComponent(studentId)}` : "";
    redirect(`/paiement/choisir?${plan}retour=${encodeURIComponent(retour)}${beneficiaire}&erreur=${encodeURIComponent(message)}`);
  }

  if (!(METHODES as readonly string[]).includes(methode) && methode !== "carte") {
    echec("Choisis un moyen de paiement.");
  }
  if (!planId) echec("Le forfait choisi est invalide.");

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

  const { data: plan } = await supabase
    .from("plans")
    .select("id, price_xof")
    .eq("id", planId)
    .eq("active", true)
    .in("tier", ["standard", "premium"])
    .maybeSingle();
  if (!plan) echec("Offre introuvable.");

  if (!process.env.JEKO_WEBHOOK_SECRET) {
    echec("Le paiement en ligne est encore en configuration. Réessaie plus tard.");
  }
  const siteConfigure = process.env.SITE_URL?.trim();
  if (!siteConfigure) echec("Le site n'est pas encore configuré pour les paiements.");
  let site: string;
  try {
    const urlSite = new URL(siteConfigure);
    const local = urlSite.hostname === "localhost" || urlSite.hostname === "127.0.0.1";
    if ((urlSite.protocol !== "https:" && !(local && urlSite.protocol === "http:")) || urlSite.username || urlSite.password) {
      throw new Error("SITE_URL_INVALIDE");
    }
    site = urlSite.origin;
  } catch {
    echec("L'adresse du site n'est pas valide pour le paiement sécurisé.");
  }

  const admin = createAdminClient();
  const { count, error: erreurAttentes } = await admin
    .from("payments")
    .select("id", { count: "exact", head: true })
    .eq("parent_id", user.id)
    .eq("status", "pending")
    .gte("created_at", new Date(Date.now() - 3600000).toISOString());
  if (erreurAttentes) echec("Impossible de vérifier les paiements en attente. Réessaie plus tard.");
  if ((count ?? 0) >= 5) echec("Trop de paiements en attente. Réessaie dans une heure.");

  const { data: paiement, error } = await admin
    .from("payments")
    .insert({
      parent_id: user.id,
      student_id: studentId,
      payment_method: methode === "carte" ? null : methode,
      plan_id: plan.id,
      provider: "jeko",
      amount_xof: plan.price_xof,
      status: "pending",
    })
    .select("id")
    .single();
  if (error || !paiement) echec("Impossible de démarrer le paiement.");

  let adresse = "";
  try {
    let referenceJeko: string;
    let adressePaiement: string;
    if (methode === "carte") {
      const lien = await creerLienPaiement({
        montantFcfa: plan.price_xof,
        titre: "Abonnement École Ivoirienne",
      });
      referenceJeko = "lien:" + lien.id;
      adressePaiement = lien.link;
    } else {
      const demande = await creerDemande({
        montantFcfa: plan.price_xof,
        reference: paiement.id,
        methode: methode as MethodeJeko,
        urlSucces: `${site}/paiement/retour?p=${paiement.id}`,
        urlEchec: `${site}/paiement/retour?p=${paiement.id}&echec=1`,
      });
      referenceJeko = demande.id;
      adressePaiement = demande.redirectUrl ?? "";
    }
    if (!referenceJeko || !adressePaiement) throw new Error("REPONSE_INCOMPLETE");
    const { data: referenceEnregistree, error: erreurReference } = await admin
      .from("payments")
      .update({ provider_ref: referenceJeko })
      .eq("id", paiement.id)
      .eq("parent_id", user.id)
      .select("id")
      .maybeSingle();
    if (erreurReference || !referenceEnregistree) {
      throw new Error("PAYMENT_REFERENCE_NOT_SAVED");
    }
    adresse = adressePaiement;
  } catch (e) {
    await admin.rpc("fail_payment", { p_payment: paiement.id });
    const code = e instanceof Error ? e.message : "ERREUR";
    console.error("[paiement] Création de la demande Jèko impossible", code);
    echec(
      code === "JEKO_NON_CONFIGURE"
        ? "Le paiement n'est pas encore configuré."
        : code === "JEKO_API_ACCESS_DISABLED"
          ? "L'accès API Jèko n'est pas activé. Le titulaire doit compléter « Création du compte » dans « Augmenter votre plafond » sur Jèko Business."
          : code === "JEKO_PARTNER_API_DISABLED"
            ? "Jèko répond que l'API Partner est désactivée (503). Si « Création du compte » est déjà complété, contacte Jèko pour vérifier l'activation technique de ton magasin."
            : code === "PAYMENT_REFERENCE_NOT_SAVED"
              ? "Le suivi du paiement n’a pas pu être enregistré. Aucun lien de paiement n’a été ouvert."
              : code.startsWith("JEKO_HTTP_401")
                ? "Les identifiants du service de paiement sont invalides."
                : code.startsWith("JEKO_HTTP_403") || code.startsWith("JEKO_HTTP_404") || code.startsWith("JEKO_HTTP_422")
                  ? "Ce moyen de paiement n’est pas disponible pour le magasin."
                  : "Le paiement n'a pas pu démarrer. Vérifie les informations et réessaie."
    );
  }
  redirect(adresse);
}
