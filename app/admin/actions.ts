"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdminPermission } from "@/lib/admin-access";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { logAdminAction } from "@/lib/admin-audit";
import { matiereDeLaClasse } from "@/lib/matieres-classe";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireNumeroLecon } from "@/lib/lecons";
import { estUnPdf, TAILLE_MAX_PDF } from "@/lib/fichiers";


function retour(message: string, ok = false): never {
  redirect(`/admin/bibliotheque?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

export async function ajouterContenu(formData: FormData) {
  const acces = await requireAdminPermission("content:manage");

  const titre = String(formData.get("title") ?? "").trim();
  const type = String(formData.get("type") ?? "");
  const numero = lireNumeroLecon(formData.get("lecon_no"));
  const niveau = Number(formData.get("level_id"));
  const matiere = Number(formData.get("subject_id")) || null;
  const annee = Number(formData.get("exam_year")) || null;
  const source = String(formData.get("source") ?? "").trim() || "L’École Ivoirienne";
  const pourTuteur = formData.get("pour_tuteur") === "on";
  const accessTier = String(formData.get("access_tier") ?? "standard");
  const fichier = formData.get("file"); const texte = String(formData.get("body") ?? "").trim();

  if (!titre) retour("Le titre est obligatoire.");
  if (numero === undefined) retour("Le numéro de leçon doit être compris entre 1 et 200.");
  if (numero && !["cours", "fiche", "exercice"].includes(type)) retour("Un numéro de leçon est réservé aux cours, fiches et exercices.");
  if (!Number.isSafeInteger(niveau) || niveau <= 0) retour("Choisissez un niveau ou une série.");
  if (matiere && !(await matiereDeLaClasse(niveau, matiere))) retour("Cette matière n’est pas enseignée dans cette classe. Choisissez une matière de la classe.");
  if (!["gratuit", "standard", "premium"].includes(accessTier)) retour("Niveau d’accès invalide.");
  const tuteurAutorise = acces.isPrincipal || hasAdminPermission(acces.permissions, "knowledge:manage");
  if (pourTuteur) {
    if (!tuteurAutorise) retour("Votre compte ne peut pas ajouter de fiches au tuteur.");
    if (texte.length < 30) retour("Pour le tuteur, collez le texte de la fiche (au moins quelques phrases).");
    if (texte.length > 12000) retour("Texte trop long pour le tuteur (12 000 caractères maximum). Découpez en plusieurs fiches.");
  }

  const admin = createAdminClient();
  let cheminFichier: string | null = null;
  let tailleFichier: number | null = null;

  if (fichier instanceof File && fichier.size > 0) {
    if (fichier.type !== "application/pdf") retour("Seuls les fichiers PDF sont acceptés.");
    if (fichier.size > TAILLE_MAX_PDF) retour("Fichier trop lourd : 4 Mo maximum.");

    const contenu = Buffer.from(await fichier.arrayBuffer());
    if (!estUnPdf(contenu)) retour("Ce fichier n’est pas un vrai PDF, ou il est abîmé.");
    cheminFichier = `${niveau}/${crypto.randomUUID()}.pdf`;
    const { error: erreurEnvoi } = await admin.storage
      .from("contenus")
      .upload(cheminFichier, contenu, { contentType: "application/pdf" });
    if (erreurEnvoi) retour("Envoi du fichier impossible : " + erreurEnvoi.message);
    tailleFichier = fichier.size;
  }

  const { data: ressource, error } = await admin.from("resources").insert({
    title: titre,
    lecon_no: numero,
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

  let tuteurOk = false;
  if (pourTuteur) {
    // Même texte, une seule saisie : le tuteur s'en sert pour répondre aux élèves
    const GENRE: Record<string, string> = {
      cours: "cours",
      fiche: "methode",
      programme: "programme",
      exercice: "exercice",
      corrige: "exercice",
      annale: "exercice",
      examen_blanc: "exercice",
    };
    const { error: erreurTuteur } = await admin.from("ai_knowledge").insert({
      level_id: niveau,
      subject_id: matiere,
      title: titre,
      kind: GENRE[type] ?? "cours",
      access_tier: accessTier,
      body: texte,
      source,
    });
    tuteurOk = !erreurTuteur;
    if (tuteurOk) {
      await logAdminAction({
        actorId: acces.userId,
        action: "ai_knowledge.created",
        resourceType: "ai_knowledge",
        details: { title: titre, level_id: niveau, from_resource: ressource.id },
      });
      revalidatePath("/admin/connaissances");
    } else {
      console.error("[admin] Fiche tuteur non créée", erreurTuteur?.code);
    }
  }

  revalidatePath("/admin/bibliotheque");
  revalidatePath("/admin");
  if (pourTuteur && !tuteurOk) {
    retour("Contenu ajouté (non publié), mais la fiche du tuteur n’a pas pu être créée. Ajoutez-la depuis Connaissances IA.");
  }
  retour(
    pourTuteur
      ? "Contenu ajouté et non publié. Le tuteur peut déjà s’en servir ; publiez-le pour l’afficher aux élèves."
      : "Contenu ajouté. Il n'est pas encore publié.",
    true,
  );
}

export async function basculerPublication(formData: FormData) {
  const acces = await requireAdminPermission("content:manage");
  const id = String(formData.get("id"));
  const dejaPublie = formData.get("publie") === "true";
  const admin = createAdminClient();
  const { error } = await admin.from("resources").update({ published: !dejaPublie, publier_le: null }).eq("id", id);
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

