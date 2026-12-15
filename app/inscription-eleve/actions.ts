"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireIdForfait } from "@/lib/abonnements-affichage";
import { normaliserTelephone } from "@/lib/telephone";
import { smsActif } from "@/lib/sms";
import { adresseVisiteur, essaiAutorise } from "@/lib/limites";
import { parrainDeLInscription } from "@/lib/parrainage";

function echec(message: string, planId: number | null): never {
  const suitePlan = planId ? `&plan=${planId}` : "";
  redirect(`/inscription-eleve?erreur=${encodeURIComponent(message)}${suitePlan}`);
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function codeFamille(): string {
  const octets = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(octets, (o) => ALPHABET[o % ALPHABET.length]).join("");
}

export async function inscrireEleve(formData: FormData) {
  const planId = lireIdForfait(formData.get("plan_id"));
  const nom = String(formData.get("full_name") ?? "").trim();
  const telephone = normaliserTelephone(String(formData.get("phone") ?? "")) ?? "";
  const identifiant = String(formData.get("username") ?? "").trim().toLowerCase();
  const motDePasse = String(formData.get("password") ?? "");
  const niveau = Number(formData.get("level_id"));
  const accord = formData.get("accord") === "on";

  if (nom.length < 3) echec("Écris ton nom complet.", planId);
  if (!niveau) echec("Choisis ton niveau ou ta série.", planId);
  if (!telephone) echec("Écris un numéro ivoirien à 10 chiffres, par exemple 07 00 00 00 00.", planId);
  if (!/^[a-z0-9._-]{3,30}$/.test(identifiant))
    echec("Identifiant : 3 à 30 caractères (lettres minuscules, chiffres, point, tiret).", planId);
  if (motDePasse.length < 8 || motDePasse.length > 72)
    echec("Mot de passe : entre 8 et 72 caractères.", planId);
  if (!accord) echec("Tu dois avoir 18 ans ou l'accord de tes parents pour t'inscrire.", planId);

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

  // Contre la création de comptes en série, qui épuiserait le quota du tuteur pour tout le monde.
  if (!(await essaiAutorise("inscriptionAdresse", await adresseVisiteur()))) {
    echec("Trop de comptes créés depuis cette connexion internet. Réessaie dans une heure.", planId);
  }

  const email = `${identifiant}@${process.env.STUDENT_EMAIL_DOMAIN}`;
  const { data: cree, error } = await admin.auth.admin.createUser({
    email,
    password: motDePasse,
    email_confirm: true,
  });
  if (error || !cree.user) echec("Cet identifiant est déjà utilisé. Essaie-en un autre.", planId);

  const parrain = await parrainDeLInscription(telephone);
  let reussi = false;
  let derniereErreur = "";
  for (let essai = 0; essai < 3 && !reussi; essai++) {
    const { error: erreurProfil } = await admin.from("profiles").insert({
      id: cree.user!.id,
      role: "student",
      full_name: nom,
      phone: telephone,
      username: identifiant,
      level_id: niveau,
      parent_id: null,
      self_registered: true,
      family_code: codeFamille(),
      referred_by: parrain,
    });
    if (!erreurProfil) reussi = true;
    else derniereErreur = erreurProfil.message;
  }
  if (!reussi) {
    await admin.auth.admin.deleteUser(cree.user!.id);
    echec(
      derniereErreur.includes("student_phone")
        ? "Ce numéro de téléphone est déjà utilisé par un autre compte élève."
        : "Erreur lors de la création du compte. Réessaie.",
      planId,
    );
  }

  const { error: erreurConnexion } = await supabase.auth.signInWithPassword({
    email,
    password: motDePasse,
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
