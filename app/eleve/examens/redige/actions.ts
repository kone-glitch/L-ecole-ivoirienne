"use server";

import { redirect } from "next/navigation";
import { accesQuiz } from "../../quiz/acces";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function commencerRedige(form: FormData): Promise<void> {
  const { userId } = await accesQuiz();
  const examen = form.get("examen");
  if (typeof examen !== "string" || !UUID.test(examen)) redirect("/eleve/examens");
  const { data, error } = await createAdminClient().rpc("examen_redige_commencer", {
    p_student: userId, p_quiz: examen,
  });
  if (error || !data) redirect("/eleve/examens?erreur=indisponible");
  redirect("/eleve/examens/redige/" + examen);
}

export async function sauverRedige(id: string, revision: number, copie: string, rendre = false): Promise<string> {
  const { userId } = await accesQuiz();
  if (typeof id !== "string" || !UUID.test(id) || !Number.isSafeInteger(revision) || revision < 0
    || typeof copie !== "string" || copie.length > 18000 || typeof rendre !== "boolean") return "invalide";
  const { data, error } = await createAdminClient().rpc("examen_redige_sauver", {
    p_student: userId, p_id: id, p_revision: revision, p_copie: copie, p_rendre: rendre,
  });
  return error ? "erreur" : String(data ?? "erreur");
}
