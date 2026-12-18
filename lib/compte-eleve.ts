import "server-only";
import { nouveauCodeFamille } from "@/lib/code-famille";

import { adresseVisiteur, essaiAutorise } from "@/lib/limites";
import { conditionsAcceptees, REFUS_CONDITIONS } from "@/lib/legal";
import { parrainDeLInscription } from "@/lib/parrainage";
import { createAdminClient } from "@/lib/supabase/admin";
import { normaliserTelephone } from "@/lib/telephone";
import { dateNaissanceValide } from "@/lib/age";

/** Vérifie les champs communs aux inscriptions élève et candidat. */
export function lireIdentite(formData: FormData) {
  const nom = String(formData.get("full_name") ?? "").trim();
  const telephone = normaliserTelephone(String(formData.get("phone") ?? "")) ?? "";
  const identifiant = String(formData.get("username") ?? "").trim().toLowerCase();
  const motDePasse = String(formData.get("password") ?? "");
  const naissance = dateNaissanceValide(formData.get("birth_date"));
  const refus = (erreur: string) => ({ ok: false as const, erreur });

  if (nom.length < 3 || nom.length > 100) return refus("Écris ton nom complet (100 caractères au plus).");
  if (!telephone) return refus("Écris un numéro ivoirien à 10 chiffres, par exemple 07 00 00 00 00.");
  if (!/^[a-z0-9._-]{3,30}$/.test(identifiant))
    return refus("Identifiant : 3 à 30 caractères (lettres minuscules, chiffres, point, tiret).");
  if (motDePasse.length < 8 || motDePasse.length > 72) return refus("Mot de passe : entre 8 et 72 caractères.");
  if (!naissance.ok) return refus(naissance.erreur);
  if (formData.get("accord") !== "on") return refus("Tu dois avoir 18 ans ou l'accord de tes parents pour t'inscrire.");
  if (!conditionsAcceptees(formData)) return refus(REFUS_CONDITIONS);
  return { ok: true as const, nom, telephone, identifiant, motDePasse, dateNaissance: naissance.date };
}

/** Crée le compte et son profil, ou rien. niveau null : candidat à un concours sans classe. */
export async function creerCompteEleve(
  identite: { nom: string; telephone: string; identifiant: string; motDePasse: string; dateNaissance: string },
  niveau: number | null,
  codeParrain?: unknown,
): Promise<{ ok: true; id: string; email: string } | { ok: false; erreur: string }> {
  // Contre la création de comptes en série, qui épuiserait le quota du tuteur pour tout le monde.
  if (!(await essaiAutorise("inscriptionAdresse", await adresseVisiteur())))
    return { ok: false, erreur: "Trop de comptes créés depuis cette connexion internet. Réessaie dans une heure." };

  const parrainage = await parrainDeLInscription(identite.telephone, codeParrain);
  if (!parrainage.ok) return parrainage;
  const admin = createAdminClient();
  const email = `${identite.identifiant}@${process.env.STUDENT_EMAIL_DOMAIN}`;
  const { data: cree, error } = await admin.auth.admin.createUser({
    email,
    password: identite.motDePasse,
    email_confirm: true,
  });
  if (error || !cree.user) return { ok: false, erreur: "Cet identifiant est déjà utilisé. Essaie-en un autre." };

  let derniereErreur = "";
  for (let essai = 0; essai < 3; essai++) {
    const { error: erreurProfil } = await admin.from("profiles").insert({
      id: cree.user.id,
      role: "student",
      full_name: identite.nom,
      phone: identite.telephone,
      username: identite.identifiant,
      birth_date: identite.dateNaissance,
      level_id: niveau,
      parent_id: null,
      self_registered: true,
      family_code: nouveauCodeFamille(),
      referred_by: parrainage.id,
    });
    if (!erreurProfil) return { ok: true, id: cree.user.id, email };
    derniereErreur = erreurProfil.message;
  }
  await admin.auth.admin.deleteUser(cree.user.id);
  return {
    ok: false,
    erreur: derniereErreur.includes("student_phone")
      ? "Ce numéro de téléphone est déjà utilisé par un autre compte élève."
      : "Erreur lors de la création du compte. Réessaie.",
  };
}
