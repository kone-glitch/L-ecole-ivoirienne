"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdminPermission } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { createAdminClient } from "@/lib/supabase/admin";

const TAILLE_MAX = 20 * 1024 * 1024; // 20 Mo

function retour(message: string, ok = false): never {
  redirect(`/admin/bibliotheque?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function ajouterContenu(formData: FormData) {
  const acces = await requireAdminPermission("content:manage");

  const titre = String(formData.get("title") ?? "").trim();
  const type = String(formData.get("type") ?? "");
  const niveau = Number(formData.get("level_id"));
  const matiere = Number(formData.get("subject_id")) || null;
  const annee = Number(formData.get("exam_year")) || null;
  const source = String(formData.get("source") ?? "").trim();
  const accessTier = String(formData.get("access_tier") ?? "standard");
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

  const { data: ressource, error } = await admin.from("resources").insert({
    title: titre,
    type,
    level_id: niveau,
    subject_id: matiere,
    exam_year: annee,
    source,
    access_tier: accessTier,
    file_path: cheminFichier,
    file_size: tailleFichier, body: texte || null,
    published: false,
  }).select("id").single();
  if (error || !ressource) {
    if (cheminFichier) await admin.storage.from("contenus").remove([cheminFichier]);
    retour("Erreur : " + (error?.message ?? "Le contenu n’a pas été créé."));
  }

  await logAdminAction({
    actorId: acces.userId,
    action: "resource.created",
    resourceType: "resources",
    resourceId: String(ressource.id),
    details: { title: titre, level_id: niveau, published: false },
  });

  revalidatePath("/admin/bibliotheque");
  revalidatePath("/admin");
  retour("Contenu ajouté. Il n'est pas encore publié.", true);
}

export async function basculerPublication(formData: FormData) {
  const acces = await requireAdminPermission("content:manage");
  const id = String(formData.get("id"));
  const dejaPublie = formData.get("publie") === "true";
  const admin = createAdminClient();
  const { error } = await admin.from("resources").update({ published: !dejaPublie }).eq("id", id);
  if (error) retour("Impossible de modifier la publication.");
  await logAdminAction({
    actorId: acces.userId,
    action: "resource.publication.updated",
    resourceType: "resources",
    resourceId: id,
    details: { published: !dejaPublie },
  });
  revalidatePath("/admin/bibliotheque");
  revalidatePath("/admin");
  redirect("/admin/bibliotheque");
}

export async function supprimerContenu(formData: FormData) {
  const acces = await requireAdminPermission("content:manage");
  const id = String(formData.get("id"));
  const admin = createAdminClient();

  const { data: contenu } = await admin
    .from("resources")
    .select("file_path")
    .eq("id", id)
    .single();
  if (contenu?.file_path) {
    await admin.storage.from("contenus").remove([contenu.file_path]);
  }

  const { error } = await admin.from("resources").delete().eq("id", id);
  if (error) retour("Impossible de supprimer ce contenu.");
  await logAdminAction({
    actorId: acces.userId,
    action: "resource.deleted",
    resourceType: "resources",
    resourceId: id,
  });
  revalidatePath("/admin/bibliotheque");
  revalidatePath("/admin");
  redirect("/admin/bibliotheque");
}

