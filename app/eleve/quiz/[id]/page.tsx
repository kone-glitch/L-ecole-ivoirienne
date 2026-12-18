import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { nomLeconClassee } from "@/lib/lecons";
import { lireOrdreLecons } from "@/lib/lire-ordre-lecons";
import Maths from "../../tuteur/Maths";
import { accesQuiz } from "../acces";
import { corrigerQuiz } from "../actions";
import BoutonCorriger from "../BoutonCorriger";
import "../quiz.css";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erreur?: string }>;
}) {
  const [{ id }, { erreur }, { niveauId, autorise, peut }] = await Promise.all([params, searchParams, accesQuiz()]);
  if (!autorise || !/^[0-9a-f-]{36}$/i.test(id)) redirect("/eleve/quiz");

  const admin = createAdminClient();
  const { data: quiz } = await admin
    .from("quiz")
    .select("id, title, lecon, lecon_no, subject_id, offre, devoir")
    .eq("id", id)
    .eq("published", true)
    .eq("level_id", niveauId ?? 0)
    .is("duree_minutes", null)
    .maybeSingle();
  if (!quiz || !peut(quiz.subject_id, quiz.offre)) redirect("/eleve/quiz");
  const positions = niveauId && quiz.subject_id && quiz.lecon_no
    ? (await lireOrdreLecons(niveauId, quiz.subject_id)).positions[quiz.subject_id] ?? {} : {};
  const titreLecon = nomLeconClassee(positions, quiz.lecon_no, quiz.lecon);
  // La bonne réponse et l'explication ne sont pas lues ici : elles ne peuvent pas arriver dans la page.
  const { data: questions } = await admin
    .from("quiz_questions")
    .select("id, question, choices, exercice")
    .eq("quiz_id", quiz.id)
    .eq("published", true)
    .order("position");

  return (
    <main className="quiz-page">
      <Link href={quiz.devoir ? "/eleve/quiz?type=devoirs" : "/eleve/quiz"} className="student-inline-link">
        <ArrowLeft size={16} aria-hidden="true" /> {quiz.devoir ? "Tous les devoirs" : "Tous les quiz"}
      </Link>
      <h1 className="quiz-titre">{quiz.title}</h1>
      {titreLecon ? <p className="break-words font-semibold">{titreLecon}</p> : null}
      <p className="quiz-consigne">
        Choisis une réponse par question. Une question laissée vide compte comme fausse.
      </p>
      {erreur === "vide" ? (
        <p role="alert" className="quiz-alerte">
          Réponds à au moins une question avant d’envoyer.
        </p>
      ) : null}
      <form action={corrigerQuiz} className="quiz-questions">
        <input type="hidden" name="quiz" value={quiz.id} />
        {(questions ?? []).map((q, i) => (
          <fieldset key={q.id} className="quiz-carte">
            <legend>
              <span className="quiz-numero">Question {i + 1}</span>
            </legend>
            {q.exercice && q.exercice !== questions?.[i - 1]?.exercice ? <div className="examen-exercice"><Maths texte={q.exercice} /></div> : null}
            <div className="quiz-enonce">
              <Maths texte={q.question} />
            </div>
            {(q.choices as string[]).map((choix, n) => (
              <label key={n} className="quiz-choix">
                <input type="radio" name={`q-${q.id}`} value={n} />
                <span>
                  <Maths texte={choix} />
                </span>
              </label>
            ))}
          </fieldset>
        ))}
        <BoutonCorriger />
      </form>
    </main>
  );
}
