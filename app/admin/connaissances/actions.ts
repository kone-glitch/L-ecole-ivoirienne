"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

const GENRES = ["cours", "methode", "formule", "exercice", "erreurs", "programme", "consignes"];

async function verifierAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  const { data: moi } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (moi?.role !== "admin") redirect("/parent");
  return supabase;
}

function retour(message: string, ok = false): never {
  redirect(`/admin/connaissances?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function ajouterFiche(formData: FormData) {
  const supabase = await verifierAdmin();

  const niveau = Number(formData.get("level_id"));
  const matiere = Number(formData.get("subject_id")) || null;
  const chapitre = String(formData.get("chapter") ?? "").trim() || null;
  const titre = String(formData.get("title") ?? "").trim();
  const genre = String(formData.get("kind") ?? "cours");
  const motsCles = String(formData.get("keywords") ?? "").trim() || null;
  const texte = String(formData.get("body") ?? "").trim();
  const source = String(formData.get("source") ?? "").trim() || null;

  if (!niveau) retour("Choisissez un niveau ou une série.");
  if (!titre) retour("Le titre est obligatoire.");
  if (!GENRES.includes(genre)) retour("Type de fiche invalide.");
  if (texte.length < 30) retour("Le texte est trop court : écris au moins quelques phrases.");
  if (texte.length > 12000)
    retour("Texte trop long (12 000 caractères maximum). Découpe en plusieurs fiches, une par chapitre.");

  const { error } = await supabase.from("ai_knowledge").insert({
    level_id: niveau,
    subject_id: matiere,
    chapter: chapitre,
    title: titre,
    kind: genre,
    keywords: motsCles,
    body: texte,
    source,
  });
  if (error) retour("Erreur : " + error.message);

  revalidatePath("/admin/connaissances");
  retour("Fiche ajoutée. L'IA l'utilise tout de suite.", true);
}

export async function basculerFiche(formData: FormData) {
  const supabase = await verifierAdmin();
  const id = String(formData.get("id"));
  const actif = formData.get("actif") === "true";
  await supabase.from("ai_knowledge").update({ active: !actif }).eq("id", id);
  revalidatePath("/admin/connaissances");
  redirect("/admin/connaissances");
}

export async function supprimerFiche(formData: FormData) {
  const supabase = await verifierAdmin();
  const id = String(formData.get("id"));
  await supabase.from("ai_knowledge").delete().eq("id", id);
  revalidatePath("/admin/connaissances");
  redirect("/admin/connaissances");
}
