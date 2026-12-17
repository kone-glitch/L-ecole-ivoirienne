"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdminPermission } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { createAdminClient } from "@/lib/supabase/admin";
import { dateHeure, lireDateHeure } from "@/lib/publication-lecons";

const PAGE = "/admin/lecons/emploi";

function retour(classe: number | null, message: string, ok = false): never {
  revalidatePath("/admin/lecons", "layout");
  redirect(`${PAGE}?${classe ? `classe=${classe}&` : ""}${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

function lireClasse(formData: FormData): number {
  const lue = String(formData.get("classe") ?? "");
  if (!/^[1-9]\d{0,5}$/.test(lue)) retour(null, "Choisis une classe.");
  return Number(lue);
}

/** Une ligne sans matière est ignorée : c'est ainsi qu'un cours est retiré. */
export async function enregistrerEmploi(formData: FormData) {
  const { userId: acteur } = await requireAdminPermission("content:manage");
  const classe = lireClasse(formData);
  const [jours, heures, matieres] = ["jour", "heure", "matiere"].map((c) => formData.getAll(c).map(String));
  const creneaux = matieres.flatMap((m, i) => (m ? [{ jour: Number(jours[i]), heure: heures[i], matiere: Number(m) }] : []));
  if (!creneaux.length) retour(classe, "Garde au moins un cours.");
  if (creneaux.some((c) => !/^([01]\d|2[0-3]):[0-5]\d/.test(c.heure ?? ""))) retour(classe, "Donne une heure à chaque cours.");
  const { data, error } = await createAdminClient().rpc("emploi_classe_regler", { p_level: classe, p_creneaux: creneaux });
  if (error) retour(classe, "Rien n'a changé : l'enregistrement a échoué. Réessaie.");
  if (data !== "ok") retour(classe, "Rien n'a changé. Les heures vont de 5 h à 22 h, avec deux matières au plus à la même heure.");
  await logAdminAction({ actorId: acteur, action: "timetable.class.updated", resourceType: "emploi_classes", details: { classe, cours: creneaux.length } });
  retour(classe, "Emploi du temps enregistré. Les élèves inscrits et les leçons déjà datées suivent.", true);
}

export async function daterLecons(formData: FormData) {
  const { userId: acteur } = await requireAdminPermission("content:manage");
  const classe = lireClasse(formData);
  const debut = String(formData.get("debut") ?? "");
  if (!lireDateHeure(`${debut}T00:00`)) retour(classe, "Choisis le premier jour de cours.");
  const { data, error } = await createAdminClient().rpc("emploi_programmer", { p_level: classe, p_debut: debut });
  if (error) retour(classe, error.message.includes("DATE") ? "Choisis une date à partir d'aujourd'hui, dans l'année." : "Rien n'a changé : l'enregistrement a échoué. Réessaie.");
  await logAdminAction({ actorId: acteur, action: "timetable.lessons.scheduled", resourceType: "resources", details: { classe, debut, lecons: data.lecons } });
  retour(classe, data.lecons
    ? `${data.lecons} leçon(s) datée(s), de ${dateHeure(`${data.premiere}Z`)} à ${dateHeure(`${data.derniere}Z`)}.`
    : "Premier jour enregistré. Aucune leçon à dater.", true);
}
