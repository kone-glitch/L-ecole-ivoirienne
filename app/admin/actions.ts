"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const TAILLE_MAX = 20 * 1024 * 1024; // 20 Mo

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
  redirect(`/admin?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function ajouterContenu(formData: FormData) {
  const supabase = await verifierAdmin();

  const titre = String(formData.get("title") ?? "").trim();
  const type = String(formData.get("type") ?? "");
  const niveau = Number(formData.get("level_id"));
  const matiere = Number(formData.get("subject_id")) || null;
  const annee = Number(formData.get("exam_year")) || null;
  const source = String(formData.get("source") ?? "").trim();
  const acces = String(formData.get("access_tier") ?? "standard");
  const fichier = formData.get("file"); const texte = String(formData.get("body") ?? "").trim();

  if (!titre) retour("Le titre est obligatoire.");
  if (!niveau) retour("Choisissez un niveau ou une série.");
  if (!source) retour("Indiquez la source (auteur ou origine) pour garder la trace des droits.");

  const admin = createAdminClient();
  let cheminFichier: string | null = null;
  let tailleFichier: number | null = null;

  if (fichier instanceof File && fichier.size > 0) {
    if (fichier.type !== "application/pdf") retour("Seuls les fichiers PDF sont acceptés.");
    if (fichier.size > TAILLE_MAX) retour("Fichier trop lourd : 20 Mo maximum.");

    cheminFichier = `${niveau}/${crypto.randomUUID()}.pdf`;
    const contenu = Buffer.from(await fichier.arrayBuffer());
    const { error: erreurEnvoi } = await admin.storage
      .from("contenus")
      .upload(cheminFichier, contenu, { contentType: "application/pdf" });
    if (erreurEnvoi) retour("Envoi du fichier impossible : " + erreurEnvoi.message);
    tailleFichier = fichier.size;
  }

  const { error } = await supabase.from("resources").insert({
    title: titre,
    type,
    level_id: niveau,
    subject_id: matiere,
    exam_year: annee,
    source,
    access_tier: acces,
    file_path: cheminFichier,
    file_size: tailleFichier, body: texte || null,
    published: false,
  });
  if (error) {
    if (cheminFichier) await admin.storage.from("contenus").remove([cheminFichier]);
    retour("Erreur : " + error.message);
  }

  revalidatePath("/admin");
  retour("Contenu ajouté. Il n'est pas encore publié.", true);
}

export async function basculerPublication(formData: FormData) {
  const supabase = await verifierAdmin();
  const id = String(formData.get("id"));
  const dejaPublie = formData.get("publie") === "true";
  await supabase.from("resources").update({ published: !dejaPublie }).eq("id", id);
  revalidatePath("/admin");
  redirect("/admin");
}

export async function supprimerContenu(formData: FormData) {
  const supabase = await verifierAdmin();
  const id = String(formData.get("id"));

  const { data: contenu } = await supabase
    .from("resources")
    .select("file_path")
    .eq("id", id)
    .single();
  if (contenu?.file_path) {
    await createAdminClient().storage.from("contenus").remove([contenu.file_path]);
  }

  await supabase.from("resources").delete().eq("id", id);
  revalidatePath("/admin");
  redirect("/admin");
}

