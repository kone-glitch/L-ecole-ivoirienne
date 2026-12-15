import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

/** Vrai si au moins un quiz est en ligne : le menu n'annonce les quiz que dans ce cas. */
export async function quizPublies(): Promise<boolean> {
  const { count, error } = await createAdminClient()
    .from("quiz")
    .select("id", { count: "exact", head: true })
    .eq("published", true);
  return !error && (count ?? 0) > 0;
}
