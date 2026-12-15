"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { createAdminClient } from "@/lib/supabase/admin";

function retour(message: string, ok = false): never {
  revalidatePath("/admin/classes");
  redirect(`/admin/classes?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function ouvrirClasse(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const id = Number(formData.get("id"));
  const ouvrir = formData.get("ouvrir") === "oui";
  if (!Number.isInteger(id) || id < 1) retour("Classe introuvable.");

  const { data, error } = await createAdminClient()
    .from("levels")
    .update({ is_open: ouvrir })
    .eq("id", id)
    .select("name")
    .maybeSingle();
  if (error || !data) retour("La classe n'a pas pu être modifiée.");
  await logAdminAction({
    actorId: acces.userId,
    action: ouvrir ? "level.opened" : "level.closed",
    resourceType: "levels",
    resourceId: String(id),
  });
  retour(`${data.name} : ${ouvrir ? "ouverte" : "fermée"} aux nouvelles inscriptions.`, true);
}

export async function ajouterSerie(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const annee = String(formData.get("annee") ?? "");
  const serie = String(formData.get("serie") ?? "").trim().toUpperCase();
  const { data, error } = await createAdminClient().rpc("admin_add_series", { p_year: annee, p_series: serie });
  if (error) retour("La série n'a pas pu être ajoutée.");
  if (data === "existe") retour("Cette série existe déjà.");
  if (data !== "ok") retour("Série invalide : écris par exemple A, C, D ou F2.");
  await logAdminAction({
    actorId: acces.userId,
    action: "level.created",
    resourceType: "levels",
    resourceId: `${annee}_${serie}`,
  });
  retour("Série ajoutée, encore fermée. Choisis ses matières avant de l'ouvrir.", true);
}

export async function ajouterMatiere(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const nom = String(formData.get("nom") ?? "").trim().replace(/\s+/g, " ");
  const code = nom
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
  const { data, error } = await createAdminClient().rpc("admin_add_subject", { p_name: nom, p_slug: code });
  if (error) retour("La matière n'a pas pu être ajoutée.");
  if (data === "existe") retour("Cette matière existe déjà.");
  if (data !== "ok") retour("Nom de matière invalide : entre 2 et 60 caractères, en commençant par une lettre.");
  await logAdminAction({
    actorId: acces.userId,
    action: "subject.created",
    resourceType: "subjects",
    resourceId: code,
  });
  retour(`${nom} ajoutée. Son code pour Clair est « ${code} ».`, true);
}

export async function reglerMatieres(formData: FormData) {
  const acces = await requirePrincipalAdmin();
  const id = Number(formData.get("id"));
  const matieres = formData.getAll("matiere").map(Number);
  if (!Number.isInteger(id) || matieres.some((m) => !Number.isInteger(m))) retour("Choix invalide.");
  const { data, error } = await createAdminClient().rpc("admin_set_level_subjects", {
    p_level: id,
    p_subjects: matieres,
  });
  if (error || data !== "ok") retour("Les matières n'ont pas pu être enregistrées.");
  await logAdminAction({
    actorId: acces.userId,
    action: "level.subjects.updated",
    resourceType: "levels",
    resourceId: String(id),
    details: { matieres },
  });
  retour("Matières de la classe enregistrées.", true);
}
