import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** Élève connecté, sa classe et son droit aux quiz (Standard et Premium). */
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
  return {
    supabase,
    userId: user.id,
    niveauId: moi.level_id as number | null,
    autorise: offre === "standard" || offre === "premium",
  };
}
