import { accesQuiz } from "../quiz/acces";
import OngletsBibliotheque from "../OngletsBibliotheque";
import ListeCopies from "./ListeCopies";
import "../quiz/quiz.css";

export default async function Page() {
  const { userId } = await accesQuiz();
  return (
    <main className="student-library-page">
      <header className="student-library-page-heading">
        <h1>Mes téléchargements</h1>
        <p>
          Les fichiers que tu télécharges restent sur cet appareil. Si tu changes de téléphone ou si tu effaces les données du
          navigateur, ils disparaissent d’ici.
        </p>
      </header>
      <OngletsBibliotheque actif="telechargements" />
      <ListeCopies eleve={userId} />
    </main>
  );
}
