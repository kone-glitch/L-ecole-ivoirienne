"use server";

import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { accesQuiz } from "../quiz/acces";
import { fournisseurExamen, ouvrirPaiementExamen } from "@/lib/paiement-examens";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function lireReponses(donnees: FormData): Record<string, number> {
  const reponses: Record<string, number> = {};
  for (const [cle, valeur] of donnees) {
    const id = cle.startsWith("q-") ? cle.slice(2) : "";
    if (UUID.test(id) && /^[0-5]$/.test(String(valeur))) reponses[id] = Number(valeur);
  }
  return reponses;
}

// La base vérifie l'abonnement, la classe, l'ouverture et la copie unique, puis fixe l'heure de fin.
export async function commencerExamen(formData: FormData) {
  const { userId } = await accesQuiz();
  const examen = String(formData.get("examen") ?? "");
  if (!UUID.test(examen)) redirect("/eleve/examens");
  const admin = createAdminClient();
  const { data: format, error: erreurFormat } = await admin.from("examens_rediges").select("quiz_id").eq("quiz_id", examen).maybeSingle();
  if (erreurFormat) redirect("/eleve/examens?erreur=indisponible");
  if (format) redirect(`/eleve/examens/redige/${examen}`);
  const { data, error } = await admin.rpc("examen_commencer_avec_paiement", { p_student: userId, p_quiz: examen, p_fournisseur: fournisseurExamen() });
  const ligne = data?.[0];
  if (error) console.error("[examen] Départ impossible", error.code);
  if (!error && ligne?.status === "ok") redirect(`/eleve/examens/copie/${ligne.session_id}`);
  redirect(`/eleve/examens?erreur=${ligne?.status === "ferme" || ligne?.status === "rendue" ? ligne.status : "indisponible"}`);
}

/** Vrai si les réponses sont enregistrées ; faux si l'épreuve est finie. */
export async function sauverCopie(session: string, donnees: FormData): Promise<boolean> {
  const { userId } = await accesQuiz();
  if (!UUID.test(session)) return false;
  const { data, error } = await createAdminClient().rpc("examen_sauver", {
    p_student: userId,
    p_session: session,
    p_reponses: lireReponses(donnees),
  });
  if (error) throw new Error("Enregistrement impossible.");
  return data === true;
}

/** Rend la copie. La note reste cachée jusqu'à la fermeture. Après la fin, seules les réponses déjà enregistrées comptent. */
export async function rendreCopie(session: string, donnees: FormData): Promise<void> {
  const { userId } = await accesQuiz();
  if (!UUID.test(session)) return;
  const { error } = await createAdminClient().rpc("examen_rendre", {
    p_student: userId,
    p_session: session,
    p_reponses: lireReponses(donnees),
  });
  if (error) throw new Error("Correction impossible.");
}

/** Le serveur déduit l’élève et le prix. Le tarif affiché sert seulement à détecter une page périmée. */
export async function payerExamen(formData: FormData) {
  const { userId, supabase, niveauId } = await accesQuiz();
  const id = String(formData.get("examen") ?? "");
  if (!UUID.test(id)) redirect("/eleve/examens");
  const refuse = `/eleve/examens/${id}?paiement=indisponible`;
  if (!niveauId) redirect(refuse);
  const { data: { user } } = await supabase.auth.getUser();
  const email = user?.email_confirmed_at ? user.email : undefined;
  const domaine = process.env.STUDENT_EMAIL_DOMAIN?.trim().toLowerCase();
  if (!email || (domaine && email.toLowerCase().endsWith(`@${domaine}`))) {
    redirect(`/eleve/examens/${id}?paiement=email`);
  }
  const url = await ouvrirPaiementExamen({ eleve: userId, examen: id, email, nom: "Élève École Ivoirienne", tarifAffiche: Number(formData.get("tarifAffiche")) });
  redirect(url ?? refuse);
}
