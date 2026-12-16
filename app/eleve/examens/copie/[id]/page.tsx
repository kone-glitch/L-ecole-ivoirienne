import { Fragment } from "react";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import Maths from "../../../tuteur/Maths";
import { accesQuiz } from "../../../quiz/acces";
import CopieExamen from "./CopieExamen";
import Exercice from "../../../quiz/Exercice";
import "../../../quiz/quiz.css";

export const dynamic = "force-dynamic";

type Question = { id: string; question: string; choix: string[]; points?: number; exercice?: string | null };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { userId }] = await Promise.all([params, accesQuiz()]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/eleve/examens");
  const admin = createAdminClient();
  const { data: session } = await admin
    .from("examen_sessions")
    .select("id, titre, sujet, reponses, ends_at, attempt_id, termine")
    .eq("id", id)
    .eq("student_id", userId)
    .maybeSingle();
  if (!session) redirect("/eleve/examens");
  if (session.termine) redirect("/eleve/examens");

  // Le temps restant vient du serveur : l'heure du téléphone n'est pas utilisée.
  const restant = Math.floor((new Date(session.ends_at).getTime() - Date.now()) / 1000);
  if (restant <= 0) {
    const { data: resultat } = await admin.rpc("examen_rendre", {
      p_student: userId,
      p_session: session.id,
      p_reponses: session.reponses,
    });
    redirect(resultat ? "/eleve/examens?copie=rendue" : "/eleve/examens?erreur=correction");
  }

  // Le sujet gardé en base contient les bonnes réponses : seuls ces champs vont dans la page.
  const questions: Question[] = (session.sujet as Question[]).map(
    ({ id, question, choix, points, exercice }) => ({ id, question, choix, points: points ?? 1, exercice }),
  );
  const pointsExercice = (texte: string) =>
    questions.reduce((n, q) => n + (q.exercice === texte ? (q.points ?? 1) : 0), 0);
  const reponses = session.reponses as Record<string, number>;

  return (
    <main className="quiz-page">
      <h1 className="quiz-titre">{session.titre}</h1>
      <CopieExamen session={session.id} restant={restant} total={questions.length}>
        {questions.map((q, i) => (
          <Fragment key={q.id}>
          {q.exercice && q.exercice !== questions[i - 1]?.exercice ? (
            <Exercice texte={q.exercice} points={pointsExercice(q.exercice)} />
          ) : null}
          <fieldset className="quiz-carte">
            <legend>
              <span className="quiz-numero">
                Question {i + 1} · {(q.points ?? 1).toLocaleString("fr-FR")} pt
              </span>
            </legend>
            <div className="quiz-enonce">
              <Maths texte={q.question} />
            </div>
            {q.choix.map((choix, n) => (
              <label key={n} className="quiz-choix">
                <input type="radio" name={`q-${q.id}`} value={n} defaultChecked={reponses[q.id] === n} />
                <span>
                  <Maths texte={choix} />
                </span>
              </label>
            ))}
          </fieldset>
          </Fragment>
        ))}
      </CopieExamen>
    </main>
  );
}
