import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import BibliothequeEleve from "../BibliothequeEleve";
import OngletsBibliotheque from "../OngletsBibliotheque";
import QuizEtSujets from "./QuizEtSujets";
import { matieresSpeciales } from "@/lib/classe-examens";
import DecouverteBibliotheque from "../DecouverteBibliotheque";
import { matieresDeClasse } from "@/lib/matieres-classe";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ProgrammeLecon } from "@/lib/lecons";
import { blocLeconPC, estPhysiqueChimieTerminaleD, NOM_BLOC_PC } from "@/lib/blocs-physique-chimie";
import { lireOrdreLecons } from "@/lib/lire-ordre-lecons";
import { estTerminaleD, ordreMatiereTerminaleD } from "@/lib/programme-terminale-d";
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
  searchParams: Promise<{ ressource?: string; matiere?: string; type?: string; q?: string; vue?: string; bloc?: string }>;
}) {
  const { ressource, matiere: matiereParam, type: typeParam, q: qParam, vue, bloc: blocParam } = await searchParams;
  const annales = typeParam === "annale";
  const ressourceSelectionnee = ressource && /^[0-9a-f-]{36}$/i.test(ressource) ? ressource : undefined;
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
  if (!moi.level_id) redirect("/candidat");

  // Suit les droits des quiz : un élève inscrit à une seule matière y retrouve aussi les siens.
  if (vue === "quiz")
    return (
      <main className="student-library-page">
        <header className="student-library-page-heading">
          <h1>Bibliothèque</h1>
          <p>Réfléchis d’abord, puis revois la correction et demande une explication.</p>
        </header>
        <OngletsBibliotheque actif="quiz" />
        <QuizEtSujets />
      </main>
    );

  // La lecture gratuite passe uniquement par la sélection Découverte.
  const { data: offre } = await supabase.rpc("current_tier", { p_user: user.id });
  const general = offre === "standard" || offre === "premium";
  // LEI Spécial : les documents des matières payées, au niveau payé, et seulement elles. La base applique la même règle.
  const speciales = offre === "premium" ? [] : (await matieresSpeciales(user.id, "bibliotheque")).toutes;
  const [matieresClasse, decouverte] = await Promise.all([
    matieresDeClasse(moi.level_id),
    offre === "gratuit" ? supabase.rpc("bibliotheque_decouverte") : null,
  ]);
  const idsClasse = new Set(matieresClasse.map((m) => m.id));
  const nomsClasse = new Set(matieresClasse.map((m) => m.name));
  const leconsDecouverte = (decouverte?.data ?? []).filter((l: { matiere: string }) => nomsClasse.has(l.matiere));
  const matieresNonTriees = general ? matieresClasse : matieresClasse.filter((x) => speciales.includes(x.id));
  const idsMatieres = matieresNonTriees.map((x) => x.id);
  const indisponible = Boolean(decouverte?.error);
  if (decouverte?.error) console.error("[bibliotheque-decouverte]", decouverte.error.code);
  if (!general && !speciales.length) {
    return (
      <main className="student-library-page">
        <header className="student-library-page-heading">
          <Link href="/eleve" className="student-inline-link">
            <ArrowLeft size={16} aria-hidden="true" /> Retour à mon espace
          </Link>
          <h1>Bibliothèque</h1>
        </header>
        <OngletsBibliotheque actif={annales ? "annales" : "cours"} />
        {ressourceSelectionnee && !indisponible && !leconsDecouverte.some((l: { id: string }) => l.id === ressourceSelectionnee) && (
          <p className="student-library-empty" role="status">Ce document n'est pas disponible dans ta classe ou ton offre.</p>
        )}
        {annales ? (
          <p className="student-empty-state">Les annales sont disponibles dans les offres donnant accès à la bibliothèque. <Link href="/eleve/offres" className="student-inline-link">Voir les offres</Link></p>
        ) : <DecouverteBibliotheque lecons={leconsDecouverte} indisponible={indisponible} />}
      </main>
    );
  }

  const demandeMatiere = /^[1-9]\d*$/.test(matiereParam ?? "") ? Number(matiereParam) : null;
  const matiereFiltre = demandeMatiere !== null && idsMatieres.includes(demandeMatiere) ? demandeMatiere : null;
  const typeFiltre = TYPES.some(([v]) => v === typeParam) ? typeParam! : null;
  const recherche = (qParam ?? "").trim().slice(0, 80);
  const matierePC = idsMatieres.find((id) => estPhysiqueChimieTerminaleD(moi.level_id, id));
  const bloc = !annales && matierePC && matiereFiltre === matierePC && (blocParam === "physique" || blocParam === "chimie") ? blocParam : null;
  const filtreActif = Boolean(matiereFiltre || typeFiltre || recherche);

  let requete = supabase
    .from("resources")
    .select("id, title, type, exam_year, has_body, file_path, level_id, subject_id, lecon_no, cle_lecon, access_tier, subjects(name)")
    .eq("published", true)
    // Sa classe seulement. La base applique la même règle.
    .eq("level_id", moi.level_id)
    .order("subject_id", { ascending: true })
    .order("lecon_no", { ascending: true, nullsFirst: false })
    .order("type", { ascending: true })
    .order("access_tier", { ascending: true })
    .order("title", { ascending: true })
    .limit(300);
  if (matiereFiltre) requete = requete.eq("subject_id", matiereFiltre);
  else if (idsMatieres.length) requete = general
    ? requete.or("subject_id.is.null,subject_id.in.(" + idsMatieres.join(",") + ")")
    : requete.in("subject_id", idsMatieres);
  if (typeFiltre) requete = requete.eq("type", typeFiltre);
  else if (!ressourceSelectionnee) requete = requete.neq("type", "annale");
  if (recherche) {
    // Les caractères spéciaux de motif sont neutralisés avant la recherche
    requete = requete.ilike("title", `%${recherche.replace(/[\\%_]/g, (c) => "\\" + c)}%`);
  }

  const [
    { data: niveaux, error: erreurNiveaux },
    { data: contenus, error: erreurContenus },
    { data: programmeLus, error: erreurProgramme },
    ordre,
  ] = await Promise.all([
    supabase.from("levels").select("id, name").eq("id", moi.level_id),
    idsMatieres.length && (demandeMatiere === null || matiereFiltre !== null) ? requete : Promise.resolve({ data: [], error: null }),
    createAdminClient()
      .from("chapters")
      .select("subject_id, position, title")
      .eq("level_id", moi.level_id)
      .not("validated_at", "is", null)
      .order("position")
      .limit(1000),
    lireOrdreLecons(moi.level_id),
  ]);

  if (erreurContenus) {
    console.error("[eleve-bibliotheque] Chargement impossible", erreurContenus.code);
  }
  if (erreurNiveaux) {
    console.error("[eleve-bibliotheque] Chargement des niveaux impossible", erreurNiveaux.code);
  }
  if (erreurProgramme) {
    // Les anciens environnements peuvent ne pas avoir encore le registre
    // validé. Les ressources correctement rattachées restent visibles.
    console.error("[eleve-bibliotheque] Programme validé indisponible", erreurProgramme.code);
  }

  const matieres = estTerminaleD(niveaux?.[0]?.name)
    ? [...matieresNonTriees].sort((a, b) => ordreMatiereTerminaleD(a.name) - ordreMatiereTerminaleD(b.name) || a.name.localeCompare(b.name, "fr"))
    : matieresNonTriees;

  const programmeParMatiere = new Map<number, ProgrammeLecon[]>();
  for (const chapitre of programmeLus ?? []) {
    if (!idsClasse.has(chapitre.subject_id)) continue;
    const liste = programmeParMatiere.get(chapitre.subject_id) ?? [];
    if (!liste.some((p) => p.numero === chapitre.position)) {
      liste.push({ numero: chapitre.position, titre: chapitre.title });
    }
    programmeParMatiere.set(chapitre.subject_id, liste);
  }

  const classes = (niveaux ?? []).map((niveau) => ({
    ...niveau,
    ressources: (contenus ?? []).filter((contenu) => contenu.level_id === niveau.id && (!bloc || ordre.erreur || blocLeconPC(niveau.id, contenu.subject_id, ordre.positions[Number(contenu.subject_id)] ?? {}, contenu.lecon_no) === bloc)).map(({ subjects, ...contenu }) => ({
        ...contenu,
        matiere: ([subjects].flat()[0] as { name?: string } | undefined)?.name ?? "Autres",
      })),
    programmes: Object.fromEntries(programmeParMatiere),
    positions: ordre.positions,
  }));

  return (
    <main className="student-library-page">
      <header className="student-library-page-heading">
        <Link href="/eleve" className="student-inline-link">
          <ArrowLeft size={16} aria-hidden="true" /> Retour à mon espace
        </Link>
        <h1>Bibliothèque</h1>
        <p>Cours, fiches, annales et corrigés de ta classe{niveaux?.[0] ? ` : ${niveaux[0].name}` : ""}.</p>
        {!general && matieres.length ? <p>LEI Spécial : {matieres.map((m) => m.name).join(", ")}.</p> : null}
      </header>
      <OngletsBibliotheque actif={annales ? "annales" : "cours"} />
      {!annales && matierePC && <nav className="flex flex-wrap gap-2" aria-label="Physique-Chimie">
        <span className="self-center font-semibold">Physique-Chimie</span>
        {(["physique", "chimie"] as const).map((b) => <Link key={b}
          href={`/eleve/bibliotheque?matiere=${matierePC}&bloc=${b}`}
          className={`student-button ${b === bloc ? "student-button-primary" : "student-button-secondary"}`}
          aria-current={b === bloc ? "page" : undefined}>{NOM_BLOC_PC[b]}</Link>)}
      </nav>}
      <form className="student-library-filters" role="search" action="/eleve/bibliotheque">
        {bloc && <input type="hidden" name="bloc" value={bloc} />}
        <label className="student-library-search">
          <Search size={17} aria-hidden="true" />
          <span className="sr-only">Rechercher un document</span>
          <input name="q" type="search" defaultValue={recherche} placeholder="Rechercher : théorème de Thalès, accord du participe…" />
        </label>
        <label>
          <span className="sr-only">Matière</span>
          <select name="matiere" defaultValue={matiereFiltre ? String(matiereFiltre) : ""}>
            <option value="">Toutes les matières</option>
            {matieres.map((m) => (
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
          <Link href="/eleve/bibliotheque" className="student-inline-link">Tout afficher</Link>
        )}
      </form>
      {demandeMatiere !== null && matiereFiltre === null ? <p role="status">Cette matière n’est pas proposée dans ta classe ou ton offre.</p> : null}
      {decouverte && !annales && <DecouverteBibliotheque lecons={leconsDecouverte} indisponible={indisponible} />}
      {ressourceSelectionnee && contenus && !contenus.some((c) => c.id === ressourceSelectionnee) && !leconsDecouverte.some((l: { id: string }) => l.id === ressourceSelectionnee) ? (
        <p className="student-library-empty" role="status">Ce document n’est pas disponible dans ta classe.</p>
      ) : null}
      {erreurContenus || erreurNiveaux ? (
        <p className="student-empty-state" role="alert">
          La bibliothèque n’a pas pu être chargée. Recharge la page ; si le problème continue, contacte l’administration.
        </p>
      ) : (
        <BibliothequeEleve classes={classes} ressourceId={ressourceSelectionnee} filtre={filtreActif} />
      )}
    </main>
  );
}

