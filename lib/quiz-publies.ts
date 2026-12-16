import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

/** Ce qui existe, verrouillé ou non : les menus n'annoncent les quiz et les examens blancs que s'il y en a. */
export async function quizPublies(): Promise<{ quiz: boolean; examens: boolean }> {
  const compter = () =>
    createAdminClient().from("quiz").select("id", { count: "exact", head: true });
  const [quiz, examens] = await Promise.all([
    compter().is("duree_minutes", null),
    compter().not("duree_minutes", "is", null),
  ]);
  return {
    quiz: !quiz.error && (quiz.count ?? 0) > 0,
    examens: !examens.error && (examens.count ?? 0) > 0,
  };
}
