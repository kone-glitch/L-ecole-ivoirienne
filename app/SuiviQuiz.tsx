import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import {
  bilan,
  derniersEssais,
  note,
  notionsFragiles,
  progres,
  type Essai,
  type LigneNotion,
} from "@/lib/suivi-quiz";
import "./suivi.css";

const jour = (d: string) =>
  new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Abidjan" });

/**
 * Résultats d'un élève. La lecture passe par la session de la personne connectée :
 * la base ne rend que les essais de l'élève lui-même ou de l'enfant lié à ce parent.
 */
export default async function SuiviQuiz({ eleveId, pour }: { eleveId: string; pour: "eleve" | "parent" }) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("quiz_attempts")
    .select("id, quiz_id, quiz_title, score, total, created_at, subjects(name)")
    .eq("student_id", eleveId)
    .order("created_at", { ascending: false })
    .limit(300);
  if (error)
    return <p role="alert" className="suivi-vide">Les résultats n’ont pas pu être chargés. Recharge la page.</p>;

  const essais: Essai[] = (data ?? []).map((e) => ({
    id: e.id,
    quizId: e.quiz_id,
    titre: e.quiz_title ?? "Quiz",
    matiere: ([e.subjects].flat()[0] as { name?: string } | undefined)?.name ?? "Autres",
    score: e.score,
    total: e.total,
    date: e.created_at,
  }));
  if (essais.length === 0)
    return (
      <p className="suivi-vide">
        {pour === "eleve"
          ? "Tu n’as pas encore fait de quiz. Ta note et tes progrès s’afficheront ici."
          : "Aucun quiz fait pour l’instant. Les notes et les progrès s’afficheront ici."}
      </p>
    );

  // Les corrections, plus lourdes, ne sont lues que pour les 40 quiz les plus récents.
  const derniers = derniersEssais(essais).slice(0, 40);
  const { data: corrections } = await supabase
    .from("quiz_attempts")
    .select("id, detail")
    .eq("student_id", eleveId)
    .in("id", derniers.map((e) => e.id));
  const notions = notionsFragiles(
    derniers.map((e) => ({
      matiere: e.matiere,
      detail: (corrections?.find((c) => c.id === e.id)?.detail ?? []) as LigneNotion[],
    })),
  ).slice(0, 10);
  const b = bilan(essais);
  const ecarts = progres(essais);

  return (
    <div className="suivi">
      <dl className="suivi-chiffres">
        <div>
          <dt>Moyenne</dt>
          <dd>{note(b.moyenne ?? 0)}<small>/20</small></dd>
        </div>
        <div>
          <dt>Quiz faits</dt>
          <dd>{b.quiz}</dd>
        </div>
        <div>
          <dt>Essais</dt>
          <dd>{b.essais}</dd>
        </div>
      </dl>
      <p className="suivi-aide">La moyenne compte la dernière note de chaque quiz.</p>

      <section className="suivi-carte">
        <h2>À revoir</h2>
        {notions.length > 0 ? (
          <>
            <ul className="suivi-notions">
              {notions.map((n) => (
                <li key={`${n.matiere}|${n.notion}`}>
                  <span><strong>{n.notion}</strong> <small>{n.matiere}</small></span>
                  <em>{n.erreurs} erreur{n.erreurs > 1 ? "s" : ""}</em>
                </li>
              ))}
            </ul>
            <p className="suivi-aide">Une notion disparaît de la liste quand le quiz est refait sans erreur dessus.</p>
          </>
        ) : corrections ? (
          <p>{pour === "eleve" ? "Rien à revoir pour l’instant. Continue !" : "Rien à revoir pour l’instant."}</p>
        ) : (
          <p>Les notions à revoir n’ont pas pu être chargées.</p>
        )}
      </section>

      <section className="suivi-carte">
        <h2>Par matière</h2>
        <ul className="suivi-matieres">
          {b.matieres.map((m) => (
            <li key={m.matiere}>
              <p>
                <span>{m.matiere} <small>{m.quiz} quiz</small></span>
                <strong>{note(m.moyenne)}/20</strong>
              </p>
              <span className="suivi-barre" aria-hidden="true"><i style={{ width: `${m.moyenne * 5}%` }} /></span>
            </li>
          ))}
        </ul>
      </section>

      <section className="suivi-carte">
        <h2>Derniers quiz</h2>
        <ul className="suivi-essais">
          {essais.slice(0, 20).map((e) => {
            const ecart = ecarts.get(e.id) ?? null;
            return (
              <li key={e.id}>
                <div>
                  {pour === "eleve" ? <Link href={`/eleve/quiz/resultat/${e.id}`}>{e.titre}</Link> : <strong>{e.titre}</strong>}
                  <small>{e.matiere} · {jour(e.date)}</small>
                </div>
                <div>
                  <strong>{e.score}/{e.total}</strong>
                  {ecart === null ? null : (
                    <small className={ecart > 0 ? "est-hausse" : ecart < 0 ? "est-baisse" : ""}>
                      {ecart === 0 ? "Comme avant" : `${ecart > 0 ? "+" : "−"}${note(Math.abs(ecart))} sur 20`}
                    </small>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
