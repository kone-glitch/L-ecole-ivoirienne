"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminPermission } from "@/lib/admin-access";
import { logAdminAction } from "@/lib/admin-audit";
import { lireQuiz, melanger } from "@/lib/quiz";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function retour(message: string, ok = false): never {
  revalidatePath("/admin/quiz");
  revalidatePath("/eleve", "layout");
  redirect(`/admin/quiz?${ok ? "ok" : "erreur"}=${encodeURIComponent(message)}`);
}

// Les erreurs reviennent dans le formulaire : le texte saisi n'est jamais perdu.
export async function enregistrerQuiz(
  _: { erreurs: string[] },
  formData: FormData,
): Promise<{ erreurs: string[] }> {
  const acces = await requireAdminPermission("content:manage");
  const id = String(formData.get("id") ?? "");
  const titre = String(formData.get("title") ?? "").trim();
  const niveau = Number(formData.get("level_id"));
  const matiere = Number(formData.get("subject_id"));
  const { questions, erreurs } = lireQuiz(String(formData.get("questions") ?? ""));
  if (titre.length < 3 || titre.length > 120) erreurs.unshift("Le titre doit contenir entre 3 et 120 caractères.");
  if (!Number.isSafeInteger(matiere) || matiere < 1) erreurs.unshift("Choisissez une matière.");
  if (!Number.isSafeInteger(niveau) || niveau < 1) erreurs.unshift("Choisissez une classe.");
  if (erreurs.length) return { erreurs: erreurs.slice(0, 12) };

  const { data, error } = await createAdminClient().rpc("quiz_enregistrer", {
    p_id: UUID.test(id) ? id : null,
    p_title: titre,
    p_level: niveau,
    p_subject: matiere,
    p_questions: questions.map((q) => melanger(q)),
  });
  if (error || !data) return { erreurs: ["Le quiz n’a pas pu être enregistré. Réessayez."] };
  await logAdminAction({
    actorId: acces.userId,
    action: id ? "quiz.updated" : "quiz.created",
    resourceType: "quiz",
    resourceId: data,
    details: { title: titre, questions: questions.length },
  });
  retour(id ? "Quiz modifié." : "Quiz enregistré en brouillon. Publiez-le quand il est relu.", true);
}

export async function publierQuiz(formData: FormData) {
  const acces = await requireAdminPermission("content:manage");
  const id = String(formData.get("id") ?? "");
  const published = formData.get("publier") === "oui";
  if (!UUID.test(id)) retour("Quiz introuvable.");
  const { data, error } = await createAdminClient()
    .from("quiz")
    .update({ published })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error || !data) retour("Le quiz n’a pas pu être modifié.");
  await logAdminAction({
    actorId: acces.userId,
    action: "quiz.status.updated",
    resourceType: "quiz",
    resourceId: id,
    details: { published },
  });
  retour(
    published ? "Quiz publié : les élèves Standard et Premium de cette classe le voient." : "Quiz retiré du site.",
    true,
  );
}

// Seul un brouillon peut être supprimé. Les notes déjà obtenues sont conservées.
export async function supprimerQuiz(formData: FormData) {
  const acces = await requireAdminPermission("content:manage");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) retour("Quiz introuvable.");
  const { data, error } = await createAdminClient()
    .from("quiz")
    .delete()
    .eq("id", id)
    .eq("published", false)
    .select("title")
    .maybeSingle();
  if (error || !data) retour("Retirez d’abord le quiz du site avant de le supprimer.");
  await logAdminAction({
    actorId: acces.userId,
    action: "quiz.deleted",
    resourceType: "quiz",
    resourceId: id,
    details: { title: data.title },
  });
  retour("Quiz supprimé.", true);
}
