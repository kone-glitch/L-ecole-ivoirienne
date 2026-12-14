import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import BibliothequeEleve from "../BibliothequeEleve";
import { ArrowLeft } from "lucide-react";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ ressource?: string }>;
}) {
  const { ressource } = await searchParams;
  const ressourceSelectionnee = ressource && /^[1-9]\d*$/.test(ressource) ? ressource : undefined;
  const cheminBibliotheque = ressourceSelectionnee
    ? `/eleve/bibliotheque?ressource=${ressourceSelectionnee}#ressource-${ressourceSelectionnee}`
    : "/eleve/bibliotheque";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/connexion?retour=${encodeURIComponent(cheminBibliotheque)}`);

  const { data: moi } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (moi?.role !== "student") redirect("/parent");

  const [
    { data: niveaux, error: erreurNiveaux },
    { data: contenus, error: erreurContenus },
  ] = await Promise.all([
    supabase.from("levels").select("id, name").order("name"),
    supabase
      .from("resources")
      .select("id, title, type, exam_year, has_body, file_path, level_id")
      .eq("published", true)
      .order("created_at", { ascending: false }),
  ]);

  if (erreurContenus) {
    console.error("[eleve-bibliotheque] Chargement impossible", erreurContenus.code);
  }
  if (erreurNiveaux) {
    console.error("[eleve-bibliotheque] Chargement des niveaux impossible", erreurNiveaux.code);
  }

  const classes = (niveaux ?? []).map((niveau) => ({
    ...niveau,
    ressources: (contenus ?? []).filter((contenu) => contenu.level_id === niveau.id),
  }));

  return (
    <main className="student-library-page">
      <header className="student-library-page-heading">
        <Link href="/eleve" className="student-inline-link">
          <ArrowLeft size={16} aria-hidden="true" /> Retour à mon espace
        </Link>
        <h1>Bibliothèque</h1>
        <p>Cours, documents, annales et corrigés publiés pour toutes les classes.</p>
      </header>
      {erreurContenus || erreurNiveaux ? (
        <p className="student-empty-state" role="alert">
          La bibliothèque n’a pas pu être chargée. Recharge la page ; si le problème continue, contacte l’administration.
        </p>
      ) : (
        <BibliothequeEleve classes={classes} ressourceId={ressourceSelectionnee} />
      )}
    </main>
  );
}
