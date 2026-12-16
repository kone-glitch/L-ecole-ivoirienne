"use server";

import { redirect } from "next/navigation";
import { creerCompteEleve, lireIdentite } from "@/lib/compte-eleve";
import { demanderAlerte, listerConcours, rejoindreConcours } from "@/lib/concours";
import { slugValide } from "@/lib/concours/regles";
import { smsActif } from "@/lib/sms";
import { createClient } from "@/lib/supabase/server";

export async function inscrireCandidat(formData: FormData) {
  const brut = formData.get("concours");
  const slug = slugValide(brut) ? brut : "";
  const echec = (message: string): never =>
    redirect(`/inscription-candidat?concours=${slug}&erreur=${encodeURIComponent(message)}`);

  const identite = lireIdentite(formData);
  if (!identite.ok) return echec(identite.erreur);
  // Vérifié avant de créer le compte : un compte sans parcours serait inutile.
  const prepa = (await listerConcours())?.find((c) => c.slug === slug);
  if (!prepa) return echec("Choisis une préparation.");
  if (!prepa.disponible && formData.get("alerte") !== "on")
    return echec("Cette préparation n’est pas encore disponible. Coche la case d’alerte pour être averti, ou choisis une autre préparation.");

  const compte = await creerCompteEleve(identite, null, formData.get("code_parrain"));
  if (!compte.ok) return echec(compte.erreur);
  // En cas d'échec ici, le compte reste valable : l'espace candidat propose de choisir le concours.
  if (prepa.disponible) await rejoindreConcours(compte.id, slug);
  else await demanderAlerte(compte.id, prepa.id);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: compte.email, password: identite.motDePasse });
  if (error) redirect("/connexion?retour=/candidat");
  redirect(smsActif() ? `/verifier-telephone?suite=${encodeURIComponent("/candidat")}` : "/candidat");
}
