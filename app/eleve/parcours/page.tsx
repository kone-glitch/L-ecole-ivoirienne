import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function Page({ searchParams }: { searchParams: Promise<{ examen?: string }> }) {
  const { examen } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  const { data: moi } = await supabase.from("profiles").select("role, level_id").eq("id", user.id).maybeSingle();
  if (moi?.role !== "student") redirect("/parent");
  if (!moi.level_id) redirect("/candidat");
  if (examen !== "bepc" && examen !== "bac") redirect("/eleve");
  const titre = examen === "bepc" ? "3e · BEPC" : "Terminale · BAC";

  return (
    <main className="lei-parcours-info">
      <Link href="/eleve" className="lei-home-inline">← Accueil élève</Link>
      <p className="lei-level">Parcours de révision</p>
      <h1>{titre}</h1>
      <p>Les cours, exercices et annales s’affichent selon la classe et la série associées à ton compte, et selon les contenus publiés.</p>
      <Link href="/eleve/bibliotheque" className="lei-home-primary">Ouvrir la bibliothèque de ma classe</Link>
    </main>
  );
}
