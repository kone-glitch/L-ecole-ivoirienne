import { redirect } from "next/navigation";
import { classer } from "@/lib/classement";
import { elevesInscrits, notesClasse, reglagesClassement } from "@/lib/classe-examens";
import RangEleve from "../RangEleve";
import { accesQuiz } from "../quiz/acces";

export const dynamic = "force-dynamic";

export default async function Page() {
  const { userId, niveauId } = await accesQuiz();
  if (!niveauId) redirect("/eleve");
  const [tous, notes, reglages] = await Promise.all([
    elevesInscrits(null),
    notesClasse(null),
    reglagesClassement(),
  ]);
  const coefs = reglages && { quiz: reglages.coef_quiz, examen: reglages.coef_examen };
  const visible = reglages?.public === true;
  const camarades = tous?.filter((e) => e.niveau === niveauId) ?? [];
  const miennes = (notes ?? []).filter((n) => n.eleveId === userId);

  return (
    <main className="quiz-page">
      <header className="student-page-header">
        <div>
          <span className="student-page-eyebrow">{camarades[0]?.classe}</span>
          <h1 className="font-display text-3xl font-extrabold leading-tight">Classement</h1>
          <p>Ta moyenne réunit tes quiz et tes examens. Seul ton premier essai à un quiz compte.</p>
        </div>
      </header>
      {!tous || !notes || !coefs ? (
        <p className="student-empty-state" role="alert">
          Le classement n’a pas pu être chargé. Recharge la page.
        </p>
      ) : miennes.length === 0 ? (
        <p className="student-empty-state">Fais un quiz ou un examen blanc pour entrer dans le classement.</p>
      ) : (
        <>
          {reglages?.recompense_active ? (
            <p className="quiz-reprise">
              <span>
                <strong>À gagner :</strong> le premier de toute la plateforme reçoit {reglages.recompense_jours} jour
                {reglages.recompense_jours > 1 ? "s" : ""} de l’offre {reglages.recompense_offre === "premium" ? "Premium" : "Standard"}. Il faut
                au moins {reglages.min_epreuves} épreuve{reglages.min_epreuves > 1 ? "s" : ""}.
              </span>
            </p>
          ) : null}
          <h2 className="quiz-sous-titre">Ma classe</h2>
          <RangEleve classement={classer(camarades, notes, coefs)} moiId={userId} visible={visible} />
          <h2 className="quiz-sous-titre">Toute la plateforme</h2>
          <RangEleve classement={classer(tous, notes, coefs)} moiId={userId} visible={visible} groupe="la plateforme" maximum={10} />
          {miennes
            .map((n) => n.matiere)
            .sort((a, b) => a.localeCompare(b, "fr"))
            .map((m) => (
              <section key={m}>
                <h2 className="quiz-sous-titre">{m}</h2>
                <RangEleve classement={classer(camarades, notes.filter((n) => n.matiere === m), coefs)} moiId={userId} visible={visible} />
              </section>
            ))}
        </>
      )}
    </main>
  );
}
