import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import SuiviQuiz from "../../../SuiviQuiz";
import { accesQuiz } from "../acces";
import "../quiz.css";

// Reste ouvert après la fin d'un abonnement : l'élève garde ses anciennes notes.
export default async function Page() {
  const { userId } = await accesQuiz();
  return (
    <main className="quiz-page">
      <Link href="/eleve/quiz" className="student-inline-link">
        <ArrowLeft size={16} aria-hidden="true" /> Tous les quiz
      </Link>
      <h1 className="quiz-titre">Mon carnet de notes</h1>
      <p className="quiz-consigne">Tes notes, tes progrès et les points à revoir.</p>
      <SuiviQuiz eleveId={userId} pour="eleve" />
    </main>
  );
}
