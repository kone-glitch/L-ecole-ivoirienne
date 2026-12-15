"use server";

import { redirect } from "next/navigation";
import { MESSAGES_REJOINDRE, rejoindreConcours } from "@/lib/concours";
import { lireEntretien } from "@/lib/concours/regles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

function retour(message: string, ok = false): never {
  redirect(`/candidat?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

async function candidat(): Promise<string> {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) redirect("/connexion?retour=/candidat");
  return user.id;
}

export async function choisirConcours(formData: FormData) {
  const id = await candidat();
  const resultat = await rejoindreConcours(id, String(formData.get("concours") ?? ""));
  if (resultat !== "ok") retour(MESSAGES_REJOINDRE[resultat] ?? MESSAGES_REJOINDRE.erreur);
  redirect("/candidat");
}

// Le parcours est toujours cherché avec l'identité de la session : un autre numéro envoyé ne donne rien.
async function modifier(parcoursId: unknown, valeurs: Record<string, unknown>) {
  const id = await candidat();
  const { data, error } = await createAdminClient()
    .from("parcours_concours")
    .update(valeurs)
    .eq("id", Number(parcoursId) || 0)
    .eq("candidat_id", id)
    .eq("actif", true)
    .select("id")
    .maybeSingle();
  if (error || !data) retour("Le changement n’a pas pu être enregistré.");
}

export async function enregistrerEntretien(formData: FormData) {
  const lecture = lireEntretien(formData);
  if (!lecture.ok) retour(lecture.erreur);
  await modifier(formData.get("parcours"), { ...lecture.valeurs, entretien_le: new Date().toISOString() });
  retour("Ton planning est enregistré.", true);
}

export async function arreterParcours(formData: FormData) {
  await modifier(formData.get("parcours"), { actif: false });
  retour("Parcours arrêté. Tes réponses sont conservées si tu le reprends.", true);
}
