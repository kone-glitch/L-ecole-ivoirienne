import "server-only";

import { redirect } from "next/navigation";
import { matieresSpeciales, specialOuvre } from "@/lib/classe-examens";
import { createClient } from "@/lib/supabase/server";
import { matieresDeClasse } from "@/lib/matieres-classe";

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
  const [speciales, matieres] = await Promise.all([
    offre === "premium" ? { toutes: [], premium: [] } : matieresSpeciales(user.id, "quiz_examens"),
    matieresDeClasse(moi.level_id ?? 0),
  ]);
  const idsMatieres = new Set(matieres.map((m) => m.id));
  return {
    supabase,
    userId: user.id,
    niveauId: moi.level_id as number | null,
    gratuit: offre === "gratuit",
    autorise: general || speciales.toutes.some((m) => idsMatieres.has(m)),
    matiereDeClasse: (matiere: number) => idsMatieres.has(matiere),
    /** Même règle que examen_autorise dans la base, qui décide toujours. */
    peut: (matiere: number, sujet: string = "standard") =>
      idsMatieres.has(matiere) && (offre === "premium" || (general && sujet !== "premium") || specialOuvre(speciales, matiere, sujet)),
  };
}
