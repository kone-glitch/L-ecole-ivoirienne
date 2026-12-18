import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { parcoursDeClasse } from "@/lib/parcours-scolaire";

export default async function Page({ searchParams }: { searchParams: Promise<{ examen?: string }> }) {
  const { examen } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  const { data: moi } = await supabase.from("profiles").select("role, level_id").eq("id", user.id).maybeSingle();
  if (moi?.role !== "student") redirect("/parent");
  if (!moi.level_id) redirect("/candidat");
  if (examen !== "bepc" && examen !== "bac") redirect("/eleve");
  const { data: niveau } = await supabase.from("levels").select("code, exam").eq("id", moi.level_id).maybeSingle();
  redirect(examen === parcoursDeClasse(niveau) ? "/eleve/bibliotheque" : "/eleve");
}
