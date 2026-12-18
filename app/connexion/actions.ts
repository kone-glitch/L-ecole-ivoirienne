"use server";

import { redirect } from "next/navigation";
import { lienDateNaissance, naissanceManquante } from "@/lib/naissance-eleve";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireIdForfait } from "@/lib/abonnements-affichage";
import { normaliserTelephone, ressembleATelephone, variantesTelephone } from "@/lib/telephone";
import { adresseVisiteur, essaiAutorise, oublierEssais, TROP_D_ESSAIS } from "@/lib/limites";

function retourBibliothequeEleve(retour: string): string | null {
  try {
    const url = new URL(retour, "https://ecole-ivoirienne.invalid");
    const identifiants = [...url.searchParams.entries()];
    if (
      url.origin !== "https://ecole-ivoirienne.invalid" ||
      url.pathname !== "/eleve/bibliotheque" ||
      identifiants.length !== 1
    ) return null;

    const [cle, id] = identifiants[0];
    if (cle !== "ressource" || !/^[0-9a-f-]{36}$/i.test(id) || url.hash !== `#ressource-${id}`) return null;
    return `/eleve/bibliotheque?ressource=${id}#ressource-${id}`;
  } catch {
    return null;
  }
}

export async function seConnecter(formData: FormData) {
  const identifiant = String(formData.get("identifiant") ?? "").trim().toLowerCase();
  const motDePasse = String(formData.get("password") ?? "");
  const planId = lireIdForfait(formData.get("plan_id"));
  const retour = String(formData.get("retour") ?? "");
  const suitePlan = planId ? `&plan=${planId}` : "";

  const supabase = await createClient();
  const echec = (message: string): never => {
    const suiteRetour = retour ? `&retour=${encodeURIComponent(retour)}` : "";
    redirect(`/connexion?erreur=${encodeURIComponent(message)}${suitePlan}${suiteRetour}`);
  };
  if (!identifiant || !motDePasse || identifiant.length > 254 || motDePasse.length > 200) {
    echec("Identifiants incorrects.");
  }

  // Essais limités par compte et par adresse, avant toute vérification du mot de passe.
  // Un même numéro écrit différemment compte pour un seul compte.
  const compteVise = (ressembleATelephone(identifiant) && normaliserTelephone(identifiant)) || identifiant;
  const adresse = await adresseVisiteur();
  const compteEtAdresse = `${compteVise}|${adresse}`;
  // L'un après l'autre : une adresse déjà bloquée n'use pas les essais du vrai propriétaire du compte.
  if (
    !(await essaiAutorise("connexionAdresse", adresse)) ||
    !(await essaiAutorise("connexionCompteEtAdresse", compteEtAdresse)) ||
    !(await essaiAutorise("connexionCompte", compteVise))
  ) {
    echec(TROP_D_ESSAIS);
  }

  // Connexion par numéro de téléphone (tous réseaux) : on retrouve le ou les comptes liés
  // à ce numéro — un parent et son enfant peuvent le partager — et on essaie le mot de passe.
  let utilisateurTelephone: { id: string } | null = null;
  if (ressembleATelephone(identifiant)) {
    const national = normaliserTelephone(identifiant);
    const admin = createAdminClient();
    const { data: comptes } = national
      ? await admin.from("profiles").select("id").in("phone", variantesTelephone(national)).limit(3)
      : { data: [] as { id: string }[] };
    for (const compte of comptes ?? []) {
      const { data: trouve } = await admin.auth.admin.getUserById(compte.id);
      if (!trouve.user?.email) continue;
      const { data: essai } = await supabase.auth.signInWithPassword({
        email: trouve.user.email,
        password: motDePasse,
      });
      if (essai.user) {
        utilisateurTelephone = essai.user;
        break;
      }
    }
    // Sinon, on continue : un identifiant élève peut n'être composé que de chiffres.
  }

  // Un élève peut toujours utiliser son identifiant même après avoir ajouté un email de récupération.
  let email = identifiant;
  if (!utilisateurTelephone && !identifiant.includes("@")) {
    const admin = createAdminClient();
    const { data: profil } = await admin
      .from("profiles")
      .select("id")
      .eq("role", "student")
      .eq("username", identifiant)
      .maybeSingle();

    if (profil) {
      const { data } = await admin.auth.admin.getUserById(profil.id);
      email = data.user?.email ?? `${identifiant}@${process.env.STUDENT_EMAIL_DOMAIN}`;
    } else {
      // Compatibilité avec les comptes élèves avant application de la migration username.
      email = `${identifiant}@${process.env.STUDENT_EMAIL_DOMAIN}`;
    }
  }

  let data: { user: { id: string } } = { user: utilisateurTelephone! };
  if (!utilisateurTelephone) {
    const resultat = await supabase.auth.signInWithPassword({ email, password: motDePasse });
    if (resultat.error || !resultat.data.user) echec("Identifiants incorrects.");
    data = { user: resultat.data.user! };
  }
  await Promise.all([
    oublierEssais("connexionCompteEtAdresse", compteEtAdresse),
    oublierEssais("connexionCompte", compteVise),
  ]);

  const { data: profil } = await supabase
    .from("profiles")
    .select("role,birth_date")
    .eq("id", data.user.id)
    .single();

  const continuer = (destination: string): never => redirect(naissanceManquante(profil) ? lienDateNaissance(destination) : destination);
  const espaceOffres = profil?.role === "student" ? "/eleve/offres" : "/parent/offres";

  if (planId) {
    const { data: forfait } = await supabase
      .from("plans")
      .select("id")
      .eq("id", planId)
      .eq("active", true)
      .in("tier", ["standard", "premium"])
      .maybeSingle();

    if (forfait) {
      if (profil?.role === "parent") redirect(`/parent/offres?plan=${forfait.id}`);
      continuer(`/paiement/choisir?plan=${forfait.id}&retour=${encodeURIComponent(espaceOffres)}`);
    }

    continuer(`${espaceOffres}?erreur=${encodeURIComponent("Le forfait choisi n’est plus disponible. Consulte les forfaits actifs.")}`);
  }

  const retoursEleve = ["/eleve", "/eleve/bibliotheque", "/eleve/historique", "/eleve/offres", "/candidat"];
  const retoursParent = ["/parent", "/parent/offres", "/parent/historique", "/parent/parametres", "/candidat"];
  const retourRessource = retourBibliothequeEleve(retour);
  if (profil?.role === "student" && (retoursEleve.includes(retour) || retourRessource)) {
    continuer(retourRessource ?? retour);
  }
  if (profil?.role === "parent" && retoursParent.includes(retour)) redirect(retour);

  continuer(profil?.role === "admin" ? "/admin" : profil?.role === "student" ? "/eleve" : "/parent");
}
