import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

/** Questions au tuteur par jour : offre générale ou LEI Spécial, la plus grande. null : illisible, la base décide quand même. */
export async function questionsParJour(eleveId: string): Promise<number | null> {
  const { data, error } = await createAdminClient().rpc("questions_par_jour", { p_student: eleveId });
  return error || typeof data !== "number" ? null : data;
}
