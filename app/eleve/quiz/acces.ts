import "server-only";

import { redirect } from "next/navigation";
import { matieresSpeciales } from "@/lib/classe-examens";
import { createClient } from "@/lib/supabase/server";

/**
 * Élève connecté, sa classe et son droit aux quiz et aux examens.
 * Standard et Premium : toutes les matières. Inscrit à une seule matière : celle-ci seulement.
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
  const speciales = offre === "premium" ? [] : await matieresSpeciales(user.id);
  return {
    supabase,
    userId: user.id,
    niveauId: moi.level_id as number | null,
    autorise: general || speciales.length > 0,
    /** Même règle que examen_autorise dans la base, qui décide toujours. */
    peut: (matiere: number, sujet: string = "standard") =>
      offre === "premium" || (general && sujet !== "premium") || speciales.includes(matiere),
  };
}
