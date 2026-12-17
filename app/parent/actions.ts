"use server";

import { codeFamilleValide } from "@/lib/code-famille";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireIdForfait } from "@/lib/abonnements-affichage";

function retour(message: string, ok = false, planId: number | null = null): never {
  const plan = planId ? `&plan=${planId}` : "";
  redirect(`/parent?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}${plan}`);
}

const CAPACITE_ATTEINTE = "Vous avez atteint le nombre d'enfants autorisé par votre offre.";
const AJOUT_INDISPONIBLE = "L'ajout d'un enfant est momentanément indisponible. Réessayez dans quelques minutes.";
const LIAISON_INDISPONIBLE = "La liaison est momentanément indisponible. Réessayez dans quelques minutes.";

// Codes famille incorrects autorisés par heure : par parent, et au total contre les essais
// répartis sur plusieurs comptes.
const CODES_FAUX_PAR_PARENT = 5;
const CODES_FAUX_AU_TOTAL = 300;

export async function ajouterEnfant(formData: FormData) {
  const planId = lireIdForfait(formData.get("plan_id"));
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (moi?.role !== "parent") retour("Action réservée aux parents.");

  const nom = String(formData.get("full_name") ?? "").trim();
  const identifiant = String(formData.get("username") ?? "").trim().toLowerCase();
  const motDePasse = String(formData.get("password") ?? "");
  const niveau = Number(formData.get("level_id"));

  if (!nom) retour("Le nom de l'enfant est obligatoire.");
  if (nom.length > 100) retour("Le nom ne peut pas dépasser 100 caractères.");
  if (!/^[a-z0-9._-]{3,30}$/.test(identifiant))
    retour("Identifiant : 3 à 30 caractères (lettres minuscules, chiffres, point, tiret).");
  if (motDePasse.length < 8 || motDePasse.length > 72)
    retour("Mot de passe : entre 8 et 72 caractères.");
  if (!Number.isSafeInteger(niveau) || niveau <= 0) retour("Choisissez un niveau.");

  // Premier contrôle, pour ne pas créer de compte inutilement. La capacité suit la meilleure
  // offre active de la famille ; elle est revérifiée sous verrou à l'enregistrement.
  const admin = createAdminClient();
  const { data: places, error: erreurPlaces } = await admin.rpc("famille_capacite_restante", {
    p_parent: user.id,
  });
  if (erreurPlaces || typeof places !== "number") {
    console.error("[famille] Contrôle de capacité indisponible:", erreurPlaces?.code);
    retour(AJOUT_INDISPONIBLE);
  }
  if (places <= 0) retour(CAPACITE_ATTEINTE);

  const email = `${identifiant}@${process.env.STUDENT_EMAIL_DOMAIN}`;

  const { data: cree, error } = await admin.auth.admin.createUser({
    email,
    password: motDePasse,
    email_confirm: true,
  });
  if (error || !cree.user) retour("Cet identifiant est déjà utilisé. Essayez-en un autre.");

  const { data: statut, error: erreurProfil } = await admin.rpc("famille_ajouter_enfant", {
    p_parent: user.id,
    p_student: cree.user!.id,
    p_full_name: nom,
    p_username: identifiant,
    p_level: niveau,
  });
  if (erreurProfil || typeof statut !== "string") {
    // Une réponse réseau perdue peut suivre une insertion déjà validée.
    // Ne pas supprimer automatiquement le compte Auth dans ce cas.
    console.error("[famille] Résultat de création à vérifier", cree.user!.id, erreurProfil?.code);
    retour(AJOUT_INDISPONIBLE);
  }
  if (statut !== "ok") {
    const { error: erreurNettoyage } = await admin.auth.admin.deleteUser(cree.user!.id);
    if (erreurNettoyage) console.error("[famille] Compte sans profil à supprimer:", cree.user!.id);
    retour(statut === "capacite" ? CAPACITE_ATTEINTE : "Erreur lors de la création du compte de l'enfant.");
  }

  revalidatePath("/parent");
  retour(`Compte créé pour ${nom}. Identifiant : ${identifiant}`, true, planId);
}

export async function lierEnfant(formData: FormData) {
  const planId = lireIdForfait(formData.get("plan_id"));
  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (moi?.role !== "parent") retour("Action réservée aux parents.");
  if (!codeFamilleValide(code)) retour("Code invalide : il contient 12 caractères. Demandez à l’élève de renouveler son code si nécessaire.");

  // Capacité, limite d'essais, liaison et enregistrement de l'essai : une seule opération en base,
  // pour que des demandes simultanées ne contournent aucune limite.
  const { data, error } = await createAdminClient()
    .rpc("famille_lier_par_code", {
      p_parent: user.id,
      p_code: code,
      p_max_rates_parent: CODES_FAUX_PAR_PARENT,
      p_max_rates_total: CODES_FAUX_AU_TOTAL,
    })
    .maybeSingle();
  const liaison = data as { statut: string; nom_eleve: string | null; essais_restants: number } | null;
  if (error || !liaison) {
    console.error("[famille] Liaison indisponible:", error?.code);
    retour(LIAISON_INDISPONIBLE);
  }
  if (liaison.statut === "capacite") retour(CAPACITE_ATTEINTE);
  if (liaison.statut === "trop_essais")
    retour("Trop de codes incorrects. Par sécurité, réessayez dans une heure, avec le code affiché dans l'espace de votre enfant.");
  if (liaison.statut === "limite_globale")
    retour("La liaison est momentanément limitée. Réessayez un peu plus tard.");
  if (liaison.statut === "introuvable") {
    const restants = liaison.essais_restants;
    retour(
      "Code introuvable, ou cet élève est déjà lié à un parent." +
        (restants > 0 ? ` Il vous reste ${restants} essai${restants > 1 ? "s" : ""} cette heure-ci.` : " Réessayez dans une heure."),
    );
  }
  if (liaison.statut !== "ok") retour("Impossible de lier ce compte.");

  revalidatePath("/parent");
  retour(`${liaison.nom_eleve} est maintenant lié à votre compte. Choisissez son offre depuis sa fiche dans l'espace parent.`, true, planId);
}

export async function reinitialiserMotDePasseEnfant(formData: FormData) {
  const studentId = String(formData.get("student_id") ?? "").trim();
  const motDePasse = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "");

  if (!/^[0-9a-f-]{36}$/i.test(studentId)) retour("Compte élève introuvable.");
  if (motDePasse.length < 8 || motDePasse.length > 72)
    retour("Le nouveau mot de passe doit contenir entre 8 et 72 caractères.");
  if (motDePasse !== confirmation) retour("Les deux mots de passe ne correspondent pas.");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (moi?.role !== "parent") retour("Action réservée aux parents.");

  const { data: enfant } = await supabase
    .from("profiles")
    .select("id, full_name")
    .eq("id", studentId)
    .eq("parent_id", user.id)
    .eq("role", "student")
    .maybeSingle();
  if (!enfant) retour("Cet élève n’est pas lié à ton compte.");

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(studentId, { password: motDePasse });
  if (error) retour("Impossible de modifier le mot de passe. Réessaie.");

  revalidatePath("/parent");
  retour(`Le mot de passe de ${enfant.full_name} a été modifié. Communique-le directement à ton enfant.`, true);
}
