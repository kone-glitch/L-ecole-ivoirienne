import "server-only";

import { redirect } from "next/navigation";
import { matieresSpeciales, specialOuvre } from "@/lib/classe-examens";
import { createClient } from "@/lib/supabase/server";

/**
 * Élève connecté, sa classe et son droit aux quiz et aux examens.
 * Standard et Premium : toutes les matières. LEI Spécial : les matières payées seulement, au niveau payé, si l'administration l'ouvre.
 */
export async function accesQuiz() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/connexion?retour=${encodeURIComponent("/eleve/quiz")}`);
  const [{ data: moi }, { data: offre }] = await Promise.all([
    supabase.from("profiles").select("role, level_id").eq("id", user.id).single(),
    supabase.rpc("current_tier", { p_user: user.id }),
  ]);
  if (moi?.role !== "student") redirect("/parent");
  const general = offre === "standard" || offre === "premium";
  const speciales = offre === "premium" ? { toutes: [], premium: [] } : await matieresSpeciales(user.id, "quiz_examens");
  return {
    supabase,
    userId: user.id,
    niveauId: moi.level_id as number | null,
    gratuit: offre === "gratuit",
    autorise: general || speciales.toutes.length > 0,
    /** Même règle que examen_autorise dans la base, qui décide toujours. */
    peut: (matiere: number, sujet: string = "standard") =>
      offre === "premium" || (general && sujet !== "premium") || specialOuvre(speciales, matiere, sujet),
  };
}
