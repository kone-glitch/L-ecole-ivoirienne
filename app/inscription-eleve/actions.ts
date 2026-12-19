"use server";

import { redirect } from "next/navigation";
import { matieresDeClasse } from "@/lib/matieres-classe";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireIdForfait } from "@/lib/abonnements-affichage";
import { creerCompteEleve, lireIdentite } from "@/lib/compte-eleve";
import { smsActif } from "@/lib/sms";
import { MAX_MATIERES_GRATUITES, MAX_MATIERES_SPECIAL } from "@/lib/special-total";
import { lireChoix } from "@/lib/special-regles";

function echec(message: string, planId: number | null): never {
  const suitePlan = planId ? `&plan=${planId}` : "";
  redirect(`/inscription-eleve?erreur=${encodeURIComponent(message)}${suitePlan}`);
}

export async function inscrireEleve(formData: FormData) {
  const planId = lireIdForfait(formData.get("plan_id"));
  const niveau = Number(formData.get("level_id"));
  const identite = lireIdentite(formData);
  if (!identite.ok) echec(identite.erreur, planId);
  if (!niveau) echec("Choisis ton niveau ou ta série.", planId);
  // Spécial : seulement les matières cochées. Ce choix ne donne aucun accès avant le paiement.
  const special = !planId && formData.get("parcours") === "special";
  const matieres = [...new Set(formData.getAll("matieres").map(Number))].filter((m) => Number.isSafeInteger(m) && m > 0);
  if (special && (!matieres.length || matieres.length > MAX_MATIERES_SPECIAL))
    echec(`Choisis entre 1 et ${MAX_MATIERES_SPECIAL} matières.`, planId);
  const choix = special ? lireChoix(formData.get("choix")).filter((c) => matieres.includes(c.matiere)) : [];
  const payantes = new Set(choix.filter((c) => c.formule > 0).map((c) => c.matiere));
  if (matieres.length - payantes.size > MAX_MATIERES_GRATUITES && special)
    echec(`Tu peux prendre ${MAX_MATIERES_GRATUITES} matières gratuites au maximum. Choisis Standard ou Premium pour les autres.`, planId);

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

  if (special) {
    const proposees = new Set((await matieresDeClasse(niveau)).map((m) => m.id));
    if (!matieres.every((m) => proposees.has(m)))
      echec("Une matière cochée n’est pas proposée dans cette classe.", planId);
  }

  const compte = await creerCompteEleve(identite, niveau, formData.get("code_parrain"));
  if (!compte.ok) echec(compte.erreur, planId);

  if (special) {
    const { error } = await admin.from("inscription_choix").insert({ student_id: compte.id, matieres });
    if (error) console.error("[inscription] Choix des matières non enregistré", error.code);
  }
  // Suite naturelle : le paiement des matières choisies, ou les abonnements généraux. L'élève peut aussi rester en Gratuit.
  const arrivee = special ? `/eleve/special${payantes.size ? "/paiement" : ""}${choix.length ? `?choix=${choix.map((c) => `${c.matiere}:${c.formule}`).join(",")}` : ""}` : "/eleve/offres";

  const { error: erreurConnexion } = await supabase.auth.signInWithPassword({
    email: compte.email,
    password: identite.motDePasse,
  });
  if (erreurConnexion) redirect(planId ? `/connexion?plan=${planId}` : "/connexion");
  if (smsActif()) {
    const suite = planId
      ? `/paiement/choisir?plan=${planId}&retour=${encodeURIComponent("/eleve/offres")}`
      : arrivee;
    redirect(`/verifier-telephone?suite=${encodeURIComponent(suite)}`);
  }
  if (planId) {
    redirect(`/paiement/choisir?plan=${planId}&retour=${encodeURIComponent("/eleve/offres")}`);
  }
  redirect(arrivee);
}
