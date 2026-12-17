"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { composer, heureValide, joursMinimum } from "@/lib/emploi-du-temps";
import { lireEmploi, matieresSuivies } from "@/lib/emploi-eleve";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const PAGE = "/eleve/emploi-du-temps";

// La base vérifie encore l'abonnement, les matières et le délai d'une semaine.
export async function creerEmploi(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const jours = [...new Set(formData.getAll("jour").map(Number))]
    .filter((j) => Number.isInteger(j) && j >= 1 && j <= 7)
    .sort((a, b) => a - b);
  const heure = String(formData.get("heure") ?? "").slice(0, 5);
  if (!heureValide(heure)) redirect(`${PAGE}?erreur=heure`);
  // La classe a son emploi du temps officiel : l'élève le suit, il n'en compose pas un autre.
  const actuel = await lireEmploi(user.id);
  if (!actuel || actuel.classe) redirect(`${PAGE}?erreur=indisponible`);
  const matieres = await matieresSuivies(user.id);
  if (!matieres) redirect(`${PAGE}?erreur=indisponible`);
  if (!matieres.length) redirect(`${PAGE}?erreur=abonnement`);
  const creneaux = jours.length < joursMinimum(matieres.length) ? null : composer(matieres, jours, heure);
  if (!creneaux) redirect(`${PAGE}?erreur=jours`);

  const { data, error } = await createAdminClient().rpc("emploi_enregistrer", {
    p_student: user.id,
    p_heure: heure,
    p_jours: jours,
    p_creneaux: creneaux,
  });
  if (error) console.error("[emploi] Enregistrement impossible", error.code);
  revalidatePath("/eleve", "layout");
  if (!error && data === "ok") redirect(`${PAGE}?ok=1`);
  redirect(`${PAGE}?erreur=${data === "abonnement" || data === "attente" ? data : "indisponible"}`);
}

/** Enregistre l'emploi du temps officiel de la classe. La base vérifie l'abonnement et les matières. */
export async function suivreClasse(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  const chezTuteur = formData.get("depuis") === "tuteur";
  const langue = /^[1-9]\d{0,5}$/.exec(String(formData.get("langue") ?? ""))?.[0];
  const { data, error } = await createAdminClient().rpc("emploi_suivre", { p_student: user.id, p_langue: langue ? Number(langue) : null });
  if (error) console.error("[emploi] Inscription impossible", error.code);
  revalidatePath("/eleve", "layout");
  if (!error && data === "ok")
    redirect(chezTuteur ? `/eleve/tuteur?info=${encodeURIComponent("Ton emploi du temps est enregistré. Sois à l’heure !")}` : `${PAGE}?ok=1`);
  if (data === "abonnement") redirect(`${PAGE}?erreur=abonnement`);
  if (data === "langue" && chezTuteur) redirect(`/eleve/tuteur?erreur=${encodeURIComponent("Choisis ta langue dans « Mon emploi du temps ».")}`);
  redirect(`${PAGE}?erreur=${data === "langue" ? "langue" : "indisponible"}`);
}
