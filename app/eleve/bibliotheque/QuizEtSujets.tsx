import Link from "next/link";
import { ArrowRight, ListChecks, Timer } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { note } from "@/lib/suivi-quiz";
import { nomLeconClassee, numeroLeconCanonique, parMatiere, type ProgrammeLecon } from "@/lib/lecons";
import { estTerminaleD, trierGroupesTerminaleD } from "@/lib/programme-terminale-d";
import { accesQuiz } from "../quiz/acces";
import QuizDecouverte from "../quiz/QuizDecouverte";
import { numeroInterneLecon, rangLecon } from "@/lib/ordre-lecons";
import { nomMatierePC, positionsAfficheesPC } from "@/lib/blocs-physique-chimie";
import { lireOrdreLecons } from "@/lib/lire-ordre-lecons";

const nomDe = (s: unknown) => ([s].flat()[0] as { name?: string } | undefined)?.name ?? "Autres";

/** Quiz et sujets de l'élève : déjà faits et corrigés, ou à faire. L'explication vient après la réflexion. */
export default async function QuizEtSujets() {
  const { supabase, userId, niveauId, peut, matiereDeClasse, gratuit } = await accesQuiz();
  const [{ data: essais, error }, { data: quiz, error: sansQuiz }, { data: programme }, { data: niveau }, ordre] = await Promise.all([
    // La base ne rend une copie d'examen qu'après la fermeture.
    supabase
      .from("quiz_attempts")
      .select("id, quiz_id, quiz_title, score, total, examen, created_at, subjects(name)")
      .eq("student_id", userId)
      .order("created_at", { ascending: false })
      .limit(300),
    createAdminClient()
      .from("quiz")
      .select("id, title, lecon, lecon_no, subject_id, offre, published, duree_minutes, subjects(name)")
      .eq("level_id", niveauId ?? 0)
      .order("title"),
    createAdminClient()
      .from("chapters")
      .select("subject_id, position, title")
      .eq("level_id", niveauId ?? 0)
      .not("validated_at", "is", null)
      .order("position")
      .limit(1000),
    createAdminClient().from("levels").select("name").eq("id", niveauId ?? 0).maybeSingle(),
    lireOrdreLecons(niveauId ?? 0),
  ]);
  if (error || sansQuiz) return <p className="student-empty-state" role="alert">Les quiz et les sujets n’ont pas pu être chargés. Recharge la page.</p>;
  // Dernier essai de chaque quiz ; chaque examen passé reste.
  const vus = new Set<string>();
  const deMaClasse = new Set((quiz ?? []).filter((q) => matiereDeClasse(q.subject_id)).map((q) => q.id));
  const faits = (essais ?? []).filter((e) => {
    // Après un changement de classe, les anciens sujets restent dans le carnet de notes, pas ici.
    if (e.quiz_id && !deMaClasse.has(e.quiz_id)) return false;
    const cle = e.examen || !e.quiz_id ? e.id : e.quiz_id;
    return !vus.has(cle) && vus.add(cle);
  });
  const quizParId = new Map((quiz ?? []).map((q) => [q.id, q]));
  const programmeParMatiere = new Map<number, ProgrammeLecon[]>();
  for (const chapitre of programme ?? []) {
    const liste = programmeParMatiere.get(chapitre.subject_id) ?? [];
    if (!liste.some((p) => p.numero === chapitre.position)) liste.push({ numero: chapitre.position, titre: chapitre.title });
    programmeParMatiere.set(chapitre.subject_id, liste);
  }
  const programmeDe = (subjectId: number | null | undefined) => programmeParMatiere.get(Number(subjectId)) ?? [];
  const rangs = (subjectId: number | null | undefined) => ordre.positions[Number(subjectId)] ?? {};
  const positionsActives = (subjectId: number | null | undefined) => Object.keys(rangs(subjectId)).length > 0;
  const numeroDuQuizObjet = (q: { lecon_no: number | null; lecon: string | null; subject_id: number | null }) =>
    positionsActives(q.subject_id) ? numeroInterneLecon(q.lecon_no)
      : numeroLeconCanonique(q.lecon_no, q.lecon, null, programmeDe(q.subject_id));
  const rangDuQuizObjet = (q: { lecon_no: number | null; lecon: string | null; subject_id: number | null }) => {
    const no = numeroDuQuizObjet(q);
    return no === null ? null : rangLecon(rangs(q.subject_id), no);
  };
  const nomDeLaLecon = (q: { lecon_no: number | null; lecon: string | null; subject_id: number | null }) => {
    const no = numeroDuQuizObjet(q);
    return nomLeconClassee(positionsAfficheesPC(niveauId, q.subject_id, rangs(q.subject_id), no), no, q.lecon);
  };
  const matiereDuQuiz = (q: (NonNullable<typeof quiz>)[number]) => nomMatierePC(nomDe(q.subjects), niveauId, q.subject_id, rangs(q.subject_id), q.lecon_no);
  const matiereDeEssai = (e: (typeof faits)[number]) => {
    const q = e.quiz_id ? quizParId.get(e.quiz_id) : undefined;
    return q && !e.examen ? matiereDuQuiz(q) : nomDe(e.subjects);
  };
  const leconDe = (id: string | null) => {
    const q = id ? quizParId.get(id) : null;
    return q && !q.duree_minutes ? nomDeLaLecon(q) : null;
  };
  const numeroDuQuiz = (id: string | null) => {
    const q = id ? quizParId.get(id) : null;
    return q && !q.duree_minutes ? rangDuQuizObjet(q) : null;
  };
  const aFaire = (quiz ?? []).filter((q) => q.published && !q.duree_minutes && peut(q.subject_id, q.offre) && !vus.has(q.id));
  const triTitreFait = (a: { quiz_title: string }, b: { quiz_title: string }) => a.quiz_title.localeCompare(b.quiz_title, "fr");
  const triTitreQuiz = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title, "fr");
  const ligneFaite = (e: (typeof faits)[number]) => (
    <li key={e.id} className="student-resource-row">
      <span className="student-resource-icon">{e.examen ? <Timer size={19} aria-hidden="true" /> : <ListChecks size={19} aria-hidden="true" />}</span>
      <div className="student-resource-copy">
        <strong>{e.quiz_title}</strong>
        {!e.examen && leconDe(e.quiz_id) ? <span className="student-resource-meta [overflow-wrap:anywhere]">{leconDe(e.quiz_id)}</span> : null}
        <span className="student-resource-meta">
          <span>{matiereDeEssai(e)} · {e.examen ? "Examen" : "Quiz"} · {note(e.score)}/{note(e.total)}</span>
          <Link href={`/eleve/tuteur?copie=${e.id}`} className="student-inline-link" aria-label={`Me l’expliquer : ${e.quiz_title}`}>Me l’expliquer</Link>
        </span>
      </div>
      <Link href={`/eleve/quiz/resultat/${e.id}`} className="student-resource-open" aria-label={`Revoir : ${e.quiz_title}`}>
        Revoir <ArrowRight size={15} aria-hidden="true" />
      </Link>
    </li>
  );
  const ligneAFaire = (q: (typeof aFaire)[number]) => (
    <li key={q.id} className="student-resource-row">
      <span className="student-resource-icon"><ListChecks size={19} aria-hidden="true" /></span>
      <div className="student-resource-copy">
        <strong>{q.title}</strong>
        {nomDeLaLecon(q) ? <span className="student-resource-meta [overflow-wrap:anywhere]">{nomDeLaLecon(q)}</span> : null}
        <span className="student-resource-meta"><span>{matiereDuQuiz(q)} · Quiz</span></span>
      </div>
      <Link href={`/eleve/quiz/${q.id}`} className="student-resource-open" aria-label={`Commencer : ${q.title}`}>
        Commencer <ArrowRight size={15} aria-hidden="true" />
      </Link>
    </li>
  );

  return (
    <div className="student-library-groups">
      {gratuit ? <QuizDecouverte supabase={supabase} /> : null}
      <section className="student-library-group">
        <h3>Déjà faits</h3>
        {faits.length ? (
          (estTerminaleD(niveau?.name)
            ? trierGroupesTerminaleD(parMatiere(faits, matiereDeEssai, (e) => e.examen ? null : numeroDuQuiz(e.quiz_id), triTitreFait))
            : parMatiere(faits, (e) => nomDe(e.subjects), (e) => e.examen ? null : numeroDuQuiz(e.quiz_id), triTitreFait)
          ).map(([matiere, liste]) => {
            const numerotes = liste.filter((e) => e.examen || numeroDuQuiz(e.quiz_id) !== null);
            const nonRattaches = liste.filter((e) => !e.examen && numeroDuQuiz(e.quiz_id) === null);
            return (
              <div key={matiere} className="mt-3">
                <h4 className="font-semibold">{matiere}</h4>
                {numerotes.length ? <ul className="student-resource-list">{numerotes.map(ligneFaite)}</ul> : null}
                {nonRattaches.length ? (
                  <section className="mt-3" aria-label={`Quiz non rattachés en ${matiere}`}>
                    <h5 className="font-semibold text-slate-700">Autres quiz non rattachés</h5>
                    <p className="text-sm text-slate-600">Ils seront placés dans la séquence après validation de leur leçon.</p>
                    <ul className="student-resource-list">{nonRattaches.map(ligneFaite)}</ul>
                  </section>
                ) : null}
              </div>
            );
          })
        ) : (
          <p className="student-library-empty">Tes quiz et tes examens corrigés apparaîtront ici.</p>
        )}
      </section>
      {aFaire.length ? (
        <section className="student-library-group">
          <h3>À faire</h3>
          {(estTerminaleD(niveau?.name)
            ? trierGroupesTerminaleD(parMatiere(aFaire, matiereDuQuiz, rangDuQuizObjet, triTitreQuiz))
            : parMatiere(aFaire, (q) => nomDe(q.subjects), rangDuQuizObjet, triTitreQuiz)
          ).map(([matiere, liste]) => {
            const rattaches = liste.filter((q) => numeroDuQuizObjet(q) !== null);
            const nonRattaches = liste.filter((q) => numeroDuQuizObjet(q) === null);
            return (
              <div key={matiere} className="mt-3">
                <h4 className="font-semibold">{matiere}</h4>
                {rattaches.length ? <ul className="student-resource-list">{rattaches.map(ligneAFaire)}</ul> : null}
                {nonRattaches.length ? (
                  <section className="mt-3" aria-label={`Quiz non rattachés en ${matiere}`}>
                    <h5 className="font-semibold text-slate-700">Autres quiz non rattachés</h5>
                    <p className="text-sm text-slate-600">Ils seront placés dans la séquence après validation de leur leçon.</p>
                    <ul className="student-resource-list">{nonRattaches.map(ligneAFaire)}</ul>
                  </section>
                ) : null}
              </div>
            );
          })}
        </section>
      ) : null}
      <p><Link href="/eleve/examens" className="student-inline-link">Voir les examens blancs</Link></p>
    </div>
  );
}

