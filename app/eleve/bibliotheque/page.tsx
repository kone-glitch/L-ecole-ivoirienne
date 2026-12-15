import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import BibliothequeEleve from "../BibliothequeEleve";
import { ArrowLeft, Search } from "lucide-react";

const TYPES: [string, string][] = [
  ["cours", "Cours"],
  ["fiche", "Fiches"],
  ["exercice", "Exercices"],
  ["corrige", "Corrigés"],
  ["annale", "Annales"],
  ["examen_blanc", "Examens blancs"],
  ["programme", "Programmes"],
];

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ ressource?: string; niveau?: string; matiere?: string; type?: string; q?: string }>;
}) {
  const { ressource, niveau: niveauParam, matiere: matiereParam, type: typeParam, q: qParam } = await searchParams;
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
    .select("role, level_id")
    .eq("id", user.id)
    .single();
  if (moi?.role !== "student") redirect("/parent");

  // L'offre Gratuit n'ouvre pas la bibliothèque. La base applique la même règle.
  const { data: offre } = await supabase.rpc("current_tier", { p_user: user.id });
  if (offre !== "standard" && offre !== "premium") {
    return (
      <main className="student-library-page">
        <header className="student-library-page-heading">
          <Link href="/eleve" className="student-inline-link">
            <ArrowLeft size={16} aria-hidden="true" /> Retour à mon espace
          </Link>
          <h1>Bibliothèque</h1>
        </header>
        <div className="student-empty-state" role="status">
          <p>
            <strong>Réservé aux offres Standard et Premium.</strong>
          </p>
          <p>L’offre Gratuit ne comprend pas la bibliothèque, les quiz et les examens. Ton tuteur reste disponible.</p>
          <p>
            <Link href="/eleve/offres" className="student-button student-button-primary">Voir les abonnements</Link>
          </p>
        </div>
      </main>
    );
  }

  // Filtres : sa classe par défaut, « tout » pour voir toutes les classes
  const niveauFiltre =
    niveauParam === "tout" ? null : /^[1-9]\d*$/.test(niveauParam ?? "") ? Number(niveauParam) : ressourceSelectionnee ? null : moi.level_id ?? null;
  const matiereFiltre = /^[1-9]\d*$/.test(matiereParam ?? "") ? Number(matiereParam) : null;
  const typeFiltre = TYPES.some(([v]) => v === typeParam) ? typeParam! : null;
  const recherche = (qParam ?? "").trim().slice(0, 80);
  const filtreActif = Boolean(matiereFiltre || typeFiltre || recherche || niveauParam);

  let requete = supabase
    .from("resources")
    .select("id, title, type, exam_year, has_body, file_path, level_id, subject_id")
    .eq("published", true)
    .order("created_at", { ascending: false })
    .limit(300);
  if (niveauFiltre) requete = requete.eq("level_id", niveauFiltre);
  if (matiereFiltre) requete = requete.eq("subject_id", matiereFiltre);
  if (typeFiltre) requete = requete.eq("type", typeFiltre);
  if (recherche) {
    // Les caractères spéciaux de motif sont neutralisés avant la recherche
    requete = requete.ilike("title", `%${recherche.replace(/[\\%_]/g, (c) => "\\" + c)}%`);
  }

  const [
    { data: niveaux, error: erreurNiveaux },
    { data: matieres },
    { data: contenus, error: erreurContenus },
  ] = await Promise.all([
    supabase.from("levels").select("id, name").order("name"),
    supabase.from("subjects").select("id, name").order("name"),
    requete,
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
        <p>Cours, fiches, annales et corrigés de L’École Ivoirienne.</p>
      </header>
      <form className="student-library-filters" role="search" action="/eleve/bibliotheque">
        <label className="student-library-search">
          <Search size={17} aria-hidden="true" />
          <span className="sr-only">Rechercher un document</span>
          <input name="q" type="search" defaultValue={recherche} placeholder="Rechercher : théorème de Thalès, accord du participe…" />
        </label>
        <label>
          <span className="sr-only">Classe</span>
          <select name="niveau" defaultValue={niveauFiltre ? String(niveauFiltre) : "tout"}>
            <option value="tout">Toutes les classes</option>
            {(niveaux ?? []).map((n) => (
              <option key={n.id} value={n.id}>{n.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Matière</span>
          <select name="matiere" defaultValue={matiereFiltre ? String(matiereFiltre) : ""}>
            <option value="">Toutes les matières</option>
            {(matieres ?? []).map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Type</span>
          <select name="type" defaultValue={typeFiltre ?? ""}>
            <option value="">Tous les types</option>
            {TYPES.map(([v, t]) => (
              <option key={v} value={v}>{t}</option>
            ))}
          </select>
        </label>
        <button type="submit" className="student-library-filter-btn">Filtrer</button>
        {filtreActif && (
          <Link href="/eleve/bibliotheque?niveau=tout" className="student-inline-link">Tout afficher</Link>
        )}
      </form>
      {erreurContenus || erreurNiveaux ? (
        <p className="student-empty-state" role="alert">
          La bibliothèque n’a pas pu être chargée. Recharge la page ; si le problème continue, contacte l’administration.
        </p>
      ) : (
        <BibliothequeEleve classes={classes} ressourceId={ressourceSelectionnee} filtre={filtreActif || Boolean(niveauFiltre)} />
      )}
    </main>
  );
}
