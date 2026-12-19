"use server";

import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { accesQuiz } from "./acces";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function corrigerQuiz(formData: FormData) {
  const { userId, niveauId, peut } = await accesQuiz();
  const quiz = String(formData.get("quiz") ?? "");
  if (!UUID.test(quiz)) redirect("/eleve/quiz");

  const reponses: Record<string, number> = {};
  for (const [cle, valeur] of formData) {
    const id = cle.startsWith("q-") ? cle.slice(2) : "";
    if (UUID.test(id) && /^[0-5]$/.test(String(valeur))) reponses[id] = Number(valeur);
  }

  // Un examen blanc passe par son chronomètre, jamais par ici.
  const { data: simple } = await createAdminClient()
    .from("quiz")
    .select("id, subject_id, offre")
    .eq("id", quiz)
    .eq("level_id", niveauId ?? 0)
    .is("duree_minutes", null)
    .is("chrono_secondes", null)
    .maybeSingle();
  if (!simple || !peut(simple.subject_id, simple.offre)) redirect("/eleve/quiz?erreur=indisponible");

  // La base vérifie l'abonnement, la classe et la limite du jour, puis calcule la note.
  const { data, error } = await createAdminClient().rpc("quiz_corriger", {
    p_student: userId,
    p_quiz: quiz,
    p_reponses: reponses,
  });
  const ligne = data?.[0];
  if (error) console.error("[quiz] Correction impossible", error.code);
  if (!error && ligne?.status === "ok") redirect(`/eleve/quiz/resultat/${ligne.attempt_id}`);
  if (ligne?.status === "vide") redirect(`/eleve/quiz/${quiz}?erreur=vide`);
  redirect(`/eleve/quiz?erreur=${ligne?.status === "limite" ? "limite" : "indisponible"}`);
}

export async function agirQuizChrono(
  quiz: string,
  action: "commencer" | "sauver" | "terminer" | "lire",
  question?: string,
  reponse?: string | number | null,
): Promise<import("./chrono-types").EtatQuizChrono> {
  if (!UUID.test(quiz) || !["commencer","sauver","terminer","lire"].includes(action))
    return { statut: "indisponible" };
  if (action === "sauver" && (!question || !UUID.test(question) || !(
    reponse === null || typeof reponse === "string" && reponse.length <= 300 ||
    typeof reponse === "number" && Number.isInteger(reponse) && reponse >= 0 && reponse <= 5
  ))) return { statut: "invalide" };
  const { userId } = await accesQuiz();
  const { data, error } = await createAdminClient().rpc("quiz_chrono", {
    p_student: userId, p_quiz: quiz, p_action: action,
    p_question: question ?? null, p_reponse: reponse ?? null,
  });
  if (error || !data) return { statut: "erreur" };
  return data as import("./chrono-types").EtatQuizChrono;
}
