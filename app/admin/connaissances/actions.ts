"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdminPermission } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { matiereDeLaClasse } from "@/lib/matieres-classe";
import { createAdminClient } from "@/lib/supabase/admin";

const GENRES = ["cours", "methode", "formule", "exercice", "erreurs", "programme", "consignes"];
const OFFRES = ["gratuit", "standard", "premium"] as const;

function retour(message: string, ok = false): never {
  redirect(`/admin/connaissances?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function ajouterFiche(formData: FormData) {
  const acces = await requireAdminPermission("knowledge:manage");
  const supabase = createAdminClient();

  const niveau = Number(formData.get("level_id"));
  const matiere = Number(formData.get("subject_id")) || null;
  const chapitre = String(formData.get("chapter") ?? "").trim() || null;
  const titre = String(formData.get("title") ?? "").trim();
  const genre = String(formData.get("kind") ?? "cours");
  const offre = String(formData.get("access_tier") ?? "gratuit");
  const motsCles = String(formData.get("keywords") ?? "").trim() || null;
  const texte = String(formData.get("body") ?? "").trim();
  const source = String(formData.get("source") ?? "").trim() || "L’École Ivoirienne";

  if (!niveau) retour("Choisissez un niveau ou une série.");
  if (matiere && !(await matiereDeLaClasse(niveau, matiere))) retour("Cette matière n’est pas enseignée dans cette classe. Choisissez une matière de la classe.");
  if (!titre) retour("Le titre est obligatoire.");
  if (!GENRES.includes(genre)) retour("Type de fiche invalide.");
  if (!OFFRES.includes(offre as (typeof OFFRES)[number])) retour("Niveau d'accès invalide.");
  if (texte.length < 30) retour("Le texte est trop court : écris au moins quelques phrases.");
  if (texte.length > 12000)
    retour("Texte trop long (12 000 caractères maximum). Découpe en plusieurs fiches, une par chapitre.");

  const { error } = await supabase.from("ai_knowledge").insert({
    level_id: niveau,
    subject_id: matiere,
    chapter: chapitre,
    title: titre,
    kind: genre,
    access_tier: offre,
    keywords: motsCles,
    body: texte,
    source,
  });
  if (error) retour("Erreur : " + error.message);
  await logAdminAction({
    actorId: acces.userId,
    action: "ai_knowledge.created",
    resourceType: "ai_knowledge",
    details: { title: titre, level_id: niveau, kind: genre, access_tier: offre },
  });

  revalidatePath("/admin/connaissances");
  retour("Fiche ajoutée. L'IA l'utilise tout de suite.", true);
}

export async function basculerFiche(formData: FormData) {
  const acces = await requireAdminPermission("knowledge:manage");
  const supabase = createAdminClient();
  const id = String(formData.get("id"));
  const actif = formData.get("actif") === "true";
  const { error } = await supabase.from("ai_knowledge").update({ active: !actif }).eq("id", id);
  if (error) retour("Impossible de modifier cette fiche.");
  await logAdminAction({
    actorId: acces.userId,
    action: "ai_knowledge.status.updated",
    resourceType: "ai_knowledge",
    resourceId: id,
    details: { active: !actif },
  });
  revalidatePath("/admin/connaissances");
  redirect("/admin/connaissances");
}

export async function supprimerFiche(formData: FormData) {
  const acces = await requireAdminPermission("knowledge:manage");
  const supabase = createAdminClient();
  const id = String(formData.get("id"));
  const { error } = await supabase.from("ai_knowledge").delete().eq("id", id);
  if (error) retour("Impossible de supprimer cette fiche.");
  await logAdminAction({
    actorId: acces.userId,
    action: "ai_knowledge.deleted",
    resourceType: "ai_knowledge",
    resourceId: id,
  });
  revalidatePath("/admin/connaissances");
  redirect("/admin/connaissances");
}
