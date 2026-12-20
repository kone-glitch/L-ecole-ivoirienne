import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Check } from "lucide-react";
import { requireAdminPermission } from "@/lib/admin-access";
import { nomLeconClassee } from "@/lib/lecons";
import { createAdminClient } from "@/lib/supabase/admin";
import { positionsAfficheesPC } from "@/lib/blocs-physique-chimie";
import { lireOrdreLecons } from "@/lib/lire-ordre-lecons";
import Maths from "@/app/eleve/tuteur/Maths";
import "../../../lecons/lecons.css";

export const dynamic = "force-dynamic";

const nom = (lien: unknown) => ([lien].flat()[0] as { name?: string } | undefined)?.name;

/** Un quiz ou un examen blanc en entier, avec les bonnes réponses. Réservé à l'administration. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPermission("content:manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const admin = createAdminClient();
  const [{ data: quiz, error }, { data: questions, error: erreurQuestions }] = await Promise.all([
    admin.from("quiz").select("id, title, lecon, lecon_no, published, offre, level_id, subject_id, duree_minutes, giga, sujet, levels(name), subjects(name)").eq("id", id).maybeSingle(),
    admin.from("quiz_questions").select("question, choices, correct_index, explanation, exercice, position").eq("quiz_id", id).order("position"),
  ]);
  if (error || erreurQuestions) throw new Error("Lecture du quiz impossible.");
  if (!quiz) notFound();
  const positions = quiz.level_id && quiz.subject_id
    ? (await lireOrdreLecons(quiz.level_id,quiz.subject_id)).positions[quiz.subject_id] ?? {} : {};
  const lecon = quiz.duree_minutes ? null : nomLeconClassee(positionsAfficheesPC(quiz.level_id, quiz.subject_id, positions, quiz.lecon_no),quiz.lecon_no,quiz.lecon);

  return (
    <main className="tdb">
      <Link href="/admin/quiz" className="lecons-retour"><ArrowLeft size={16} aria-hidden="true" /> Quiz et examens</Link>
      <header className="tdb-entete">
        <div>
          <h2>{quiz.title}</h2>
          <p>
            {[quiz.giga ? "Giga examen" : quiz.duree_minutes ? "Examen blanc" : "Quiz", nom(quiz.levels), nom(quiz.subjects), lecon, quiz.offre === "premium" ? "Premium" : "Standard", quiz.published ? "Déverrouillé" : "Verrouillé"].filter(Boolean).join(" · ")}
          </p>
        </div>
        {quiz.duree_minutes && quiz.published ? null : <Link href={`/admin/quiz?id=${quiz.id}`} className="lecons-bouton">Modifier</Link>}
      </header>
      {quiz.sujet ? <article className="tdb-panneau"><p className="lecon-corps"><Maths texte={quiz.sujet} /></p></article> : null}
      {questions?.length ? (
        <ol className="lecons-liste">
          {questions.map((q, i) => (
            <li key={q.position ?? i} className="tdb-panneau">
              {q.exercice && q.exercice !== questions[i - 1]?.exercice ? <p className="lecon-corps"><Maths texte={q.exercice} /></p> : null}
              <h3>Question {i + 1} : <Maths texte={q.question} /></h3>
              <ul className="quiz-choix">
                {(q.choices as string[]).map((c, n) => (
                  <li key={n} className={n === q.correct_index ? "is-juste" : ""}>
                    {n === q.correct_index ? <Check size={16} aria-hidden="true" /> : null} <Maths texte={c} />
                    {n === q.correct_index ? <span className="lecons-compte"> Bonne réponse</span> : null}
                  </li>
                ))}
              </ul>
              {q.explanation ? <p className="lecon-corps"><Maths texte={q.explanation} /></p> : null}
            </li>
          ))}
        </ol>
      ) : quiz.sujet ? null : <p className="tdb-vide">Aucune question.</p>}
    </main>
  );
}
