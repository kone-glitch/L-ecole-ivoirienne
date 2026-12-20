import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Lock, LockOpen, Pencil } from "lucide-react";
import { requireAdminPermission } from "@/lib/admin-access";
import { nomLeconClassee, sansNumeroLecon } from "@/lib/lecons";
import { blocLeconPC, nomMatierePC, positionsAfficheesPC } from "@/lib/blocs-physique-chimie";
import { lireOrdreLecons } from "@/lib/lire-ordre-lecons";
import { createAdminClient } from "@/lib/supabase/admin";
import "../lecons.css";

export const dynamic = "force-dynamic";

const OFFRES = [["gratuit", "Gratuit"], ["standard", "Standard"], ["premium", "Premium"]] as const;
const numero = (v?: string) => (/^[1-9]\d{0,5}$/.test(v ?? "") ? Number(v) : null);
type Question = { question: string; choices: string[]; correct_index: number; explanation: string | null; position: number };

/** Une leçon complète, offre par offre, avec son quiz : ce que voit l'élève de chaque offre. */
export default async function Page({ searchParams }: {
  searchParams: Promise<{ classe?: string; matiere?: string; no?: string; offre?: string }>;
}) {
  await requireAdminPermission("content:manage");
  const p = await searchParams;
  const [classe, matiere, no] = [numero(p.classe), numero(p.matiere), numero(p.no)];
  if (!classe || !matiere || !no) notFound();
  const offre = OFFRES.find(([v]) => v === p.offre)?.[0] ?? "gratuit";
  const admin = createAdminClient();
  const [{ data: textes, error }, { data: quiz }, { data: noms }, ordre] = await Promise.all([
    admin.from("resources").select("id, title, type, access_tier, published, body")
      .eq("level_id", classe).eq("subject_id", matiere).eq("lecon_no", no).order("created_at"),
    admin.from("quiz").select("id, title, published, quiz_questions(question, choices, correct_index, explanation, position)")
      .eq("level_id", classe).eq("subject_id", matiere).eq("lecon_no", no).limit(1).maybeSingle(),
    admin.from("levels").select("name, subjects:level_subjects(subjects(id, name))").eq("id", classe).maybeSingle(),
    lireOrdreLecons(classe, matiere),
  ]);
  if (error) throw new Error("Lecture de la leçon impossible.");
  if (!textes?.length) notFound();
  const nomMatiere = ([noms?.subjects].flat() as { subjects?: { id: number; name: string } | { id: number; name: string }[] }[])
    .flatMap((x) => [x?.subjects].flat()).find((m) => m?.id === matiere)?.name;
  const positions = ordre.positions[matiere] ?? {};
  const bloc = blocLeconPC(classe, matiere, positions, no);
  const affichage = positionsAfficheesPC(classe, matiere, positions, no);
  const choisis = textes.filter((t) => t.access_tier === offre);
  const sections = [
    { id: "cours", nom: "Cours", textes: choisis.filter((t) => t.type !== "exercice") },
    { id: "exercices", nom: "Exercices", textes: choisis.filter((t) => t.type === "exercice") },
  ] as const;
  const questions = ((quiz?.quiz_questions ?? []) as Question[]).sort((a, b) => a.position - b.position);
  const publiee = textes.every((t) => t.published);
  const lien = (o: string) => `/admin/lecons/lecon?classe=${classe}&matiere=${matiere}&no=${no}&offre=${o}`;

  return (
    <main className="tdb">
      <Link href={`/admin/lecons?classe=${classe}&matiere=${matiere}${bloc ? "&bloc=" + bloc : ""}#lecon-${no}`} className="lecons-retour">
        <ArrowLeft size={16} aria-hidden="true" /> Toutes les leçons de cette matière
      </Link>
      <header className="tdb-entete">
        <div>
          <h2>{nomLeconClassee(affichage, no, textes.find((t) => t.type === "cours")?.title ?? textes[0].title)}</h2>
          <p>{[noms?.name, nomMatierePC(nomMatiere ?? "", classe, matiere, positions, no)].filter(Boolean).join(" · ")}</p>
        </div>
        <span className={`lecon-etat ${publiee ? "is-publiee" : ""}`}>
          {publiee ? <LockOpen size={14} aria-hidden="true" /> : <Lock size={14} aria-hidden="true" />}
          {publiee ? "Publiée" : "Verrouillée"}
        </span>
      </header>

      <nav className="lecon-onglets" aria-label="Offres">
        {OFFRES.map(([v, nom]) => (
          <Link key={v} href={lien(v)} aria-current={v === offre ? "page" : undefined} className={v === offre ? "is-actif" : ""}>
            {nom}
          </Link>
        ))}
      </nav>

      <nav className="lecon-onglets flex-wrap" aria-label="Contenu de la leçon">
        {sections.map(({ id, nom }) => <a key={id} href={`#${id}`}>{nom}</a>)}
        <a href="#quiz">Quiz</a>
      </nav>

      {sections.map(({ id, nom, textes: documents }) => (
        <section key={id} id={id} aria-labelledby={`titre-${id}`} className="tdb-panneau scroll-mt-24">
          <h3 id={`titre-${id}`}>{nom}</h3>
          {documents.length ? documents.map((t) => (
            <article key={t.id}>
              <div className="lecon-tete">
                <h4>{Object.keys(positions).length ? sansNumeroLecon(t.title) : t.title}</h4>
                <Link href={`/admin/document/${t.id}#modifier`} className="lecons-bouton is-discret">
                  <Pencil size={16} aria-hidden="true" /> Modifier
                </Link>
              </div>
              {t.body ? <p className="lecon-corps">{t.body}</p> : <p>Ce texte est vide.</p>}
            </article>
          )) : <p>{id === "cours" ? "Aucun cours pour cette offre." : "Aucun exercice pour cette offre."}</p>}
        </section>
      ))}

      <section id="quiz" aria-labelledby="titre-quiz" className="tdb-panneau scroll-mt-24">
        <h3 id="titre-quiz">Quiz de la leçon</h3>
        {quiz ? (
          <>
            <p className="lecons-compte">
              {questions.length} question{questions.length > 1 ? "s" : ""} · note sur 20 · {quiz.published ? "publié" : "non publié"}
              {questions.length < 5 ? " · il faut au moins 5 questions" : ""}
            </p>
            <ol className="lecon-quiz">
              {questions.map((q) => (
                <li key={q.position}>
                  <strong>{q.question}</strong>
                  <ul>{q.choices.map((c, i) => <li key={i} className={i === q.correct_index ? "is-bonne" : ""}>{c}{i === q.correct_index ? " (bonne réponse)" : ""}</li>)}</ul>
                  {q.explanation ? <p>{q.explanation}</p> : null}
                </li>
              ))}
            </ol>
            <Link href={`/admin/quiz?id=${quiz.id}`} className="lecons-bouton is-discret"><Pencil size={16} aria-hidden="true" /> Modifier le quiz</Link>
          </>
        ) : <p>Quiz non encore préparé pour cette leçon.</p>}
      </section>
    </main>
  );
}
