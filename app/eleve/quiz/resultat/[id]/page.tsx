import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Check, X } from "lucide-react";
import { appreciation, notionsARevoir, type LigneResultat } from "@/lib/quiz";
import Maths from "../../../tuteur/Maths";
import { accesQuiz } from "../../acces";
import "../../quiz.css";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { supabase, userId }] = await Promise.all([params, accesQuiz()]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/eleve/quiz");
  const { data: essai } = await supabase
    .from("quiz_attempts")
    .select("quiz_id, quiz_title, score, total, detail")
    .eq("id", id)
    .eq("student_id", userId)
    .maybeSingle();
  if (!essai) redirect("/eleve/quiz");
  const detail = (essai.detail ?? []) as LigneResultat[];
  const notions = notionsARevoir(detail);

  return (
    <main className="quiz-page">
      <Link href="/eleve/quiz" className="student-inline-link">
        <ArrowLeft size={16} aria-hidden="true" /> Tous les quiz
      </Link>
      <h1 className="quiz-titre">{essai.quiz_title}</h1>
      <section className="quiz-note" aria-label="Ta note">
        <strong>
          {essai.score}
          <small>/{essai.total}</small>
        </strong>
        <p>{appreciation(essai.score, essai.total)}</p>
      </section>

      {notions.length > 0 ? (
        <section className="quiz-carte">
          <h2>À revoir</h2>
          <ul className="quiz-notions">
            {notions.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          <p>Demande à ton tuteur de t’expliquer ces notions.</p>
        </section>
      ) : null}
      <div className="quiz-actions">
        {essai.quiz_id ? (
          <Link href={`/eleve/quiz/${essai.quiz_id}`} className="student-button student-button-primary">
            Recommencer
          </Link>
        ) : null}
        <Link href="/eleve/tuteur" className="student-button student-button-secondary">
          Demander au tuteur
        </Link>
      </div>

      <h2 className="quiz-sous-titre">Correction</h2>
      <div className="quiz-questions">
        {detail.map((l, i) => {
          const juste = l.choisi === l.correct;
          return (
            <section key={i} className="quiz-carte">
              <p className={`quiz-verdict ${juste ? "est-juste" : "est-faux"}`}>
                {juste ? <Check size={17} aria-hidden="true" /> : <X size={17} aria-hidden="true" />}
                Question {i + 1} : {juste ? "juste" : l.choisi === null ? "sans réponse" : "faux"}
              </p>
              <div className="quiz-enonce">
                <Maths texte={l.question} />
              </div>
              <ul className="quiz-corrige">
                {l.choix.map((choix, n) => (
                  <li key={n} className={n === l.correct ? "est-juste" : n === l.choisi ? "est-faux" : ""}>
                    <span>
                      <Maths texte={choix} />
                    </span>
                    {n === l.correct ? <em>Bonne réponse</em> : n === l.choisi ? <em>Ta réponse</em> : null}
                  </li>
                ))}
              </ul>
              {l.explication ? (
                <div className="quiz-explication">
                  <strong>Pourquoi ?</strong> <Maths texte={l.explication} />
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
    </main>
  );
}
