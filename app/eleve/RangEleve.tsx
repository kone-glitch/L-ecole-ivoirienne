import { nomCourt, rangLisible, type Classement as Donnees } from "@/lib/classement";
import { note } from "@/lib/suivi-quiz";
import "./quiz/quiz.css";

/** Rang de l'élève. La liste des autres n'est envoyée à la page que si l'administration l'a rendue publique. */
export default function RangEleve({
  classement,
  moiId,
  visible,
  groupe = "la classe",
  maximum,
}: {
  classement: Donnees;
  moiId: string;
  visible: boolean;
  groupe?: string;
  /** Nombre de lignes montrées. L'élève voit toujours la sienne. */
  maximum?: number;
}) {
  const moi = classement.lignes.find((l) => l.eleveId === moiId);
  if (!moi) return <p className="student-empty-state">Tu n’as pas encore de note ici.</p>;
  const total = classement.lignes.length;
  return (
    <>
      <section className="quiz-note" aria-label="Ton rang">
        <strong>{rangLisible(moi.rang, moi.exAequo)}</strong>
        <p>
          sur {total} élève{total > 1 ? "s" : ""}, avec {note(moi.moyenne)}/20. Moyenne de {groupe} : {note(classement.moyenneClasse ?? 0)}/20.
        </p>
      </section>
      {visible ? (
        <ol className="examen-classement">
          {classement.lignes
            .filter((l, i) => !maximum || i < maximum || l.eleveId === moiId)
            .map((l) => (
              <li key={l.eleveId} className={l.eleveId === moiId ? "est-moi" : undefined}>
                <strong>{rangLisible(l.rang)}</strong>
                <span>
                  {l.eleveId === moiId ? `${l.nom} (toi)` : nomCourt(l.nom)}
                  {maximum ? ` · ${l.classe}` : ""} {l.special ? <small>{l.special}</small> : null}
                </span>
                <strong>{note(l.moyenne)}/20</strong>
              </li>
            ))}
        </ol>
      ) : null}
    </>
  );
}
