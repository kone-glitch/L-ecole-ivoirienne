import Link from "next/link";
import { ArrowRight, Lock, MessageCircle, Timer } from "lucide-react";
import { dateLisible, dureeLisible, etatExamen } from "@/lib/examens";
import { createAdminClient } from "@/lib/supabase/admin";
import { note } from "@/lib/suivi-quiz";
import { offresAvec } from "@/lib/classe-examens";
import { accesQuiz } from "../quiz/acces";
import "../quiz/quiz.css";

const ERREURS: Record<string, string> = {
  ferme: "Cet examen n’est pas ouvert en ce moment.",
  rendue: "Tu as déjà rendu ta copie pour cet examen.",
  indisponible: "Cet examen n’a pas pu être ouvert. Réessaie dans un instant.",
  correction: "Le temps est écoulé. Tes réponses enregistrées sont gardées : ta note arrivera dans ton carnet de notes.",
};

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; copie?: string }> }) {
  const { erreur, copie } = await searchParams;
  const { supabase, userId, niveauId, autorise, peut } = await accesQuiz();
  const admin = createAdminClient();
  // Les copies abandonnées dont le temps est écoulé sont corrigées avant l'affichage.
  await admin.rpc("examen_cloturer", { p_student: userId });

  const [{ data: tous, error }, { data: essais }, { data: sessions }] = await Promise.all([
    admin
      .from("quiz")
      .select("id, title, published, subject_id, offre, duree_minutes, giga, ouvre_le, ferme_le, subjects(name), quiz_questions(count)")
      .eq("level_id", niveauId ?? 0)
      .not("duree_minutes", "is", null)
      .order("ouvre_le", { ascending: false, nullsFirst: false }),
    // La base ne rend les notes d'examen qu'après la fermeture.
    supabase
      .from("quiz_attempts")
      .select("id, quiz_id, score, total, created_at")
      .eq("student_id", userId)
      .eq("examen", true)
      .order("created_at", { ascending: false })
      .limit(300),
    admin.from("examen_sessions").select("id, quiz_id, titre, termine, started_at").eq("student_id", userId),
  ]);
  const examens = (tous ?? []).filter((e) => peut(e.subject_id));
  const ouvertes = (sessions ?? []).filter((s) => !s.termine);

  return (
    <main className="quiz-page">
      <header className="student-page-header">
        <div>
          <span className="student-page-eyebrow">Prépare-toi</span>
          <h1 className="font-display text-3xl font-extrabold leading-tight">Examens blancs</h1>
          <p>Le sujet s’ouvre à l’heure annoncée. Tu composes une seule fois, comme le jour de l’examen.</p>
        </div>
        <Link href="/eleve/quiz/resultats" className="student-button student-button-secondary">
          Carnet de notes
        </Link>
      </header>
      {erreur && ERREURS[erreur] ? (
        <p role="alert" className="quiz-alerte">
          {ERREURS[erreur]}
        </p>
      ) : null}
      {copie === "rendue" ? (
        <p role="status" className="quiz-reprise">
          <span>
            <strong>Ta copie est rendue.</strong> Ta note et la correction s’afficheront ici à la fermeture de l’examen.
          </span>
        </p>
      ) : null}
      {ouvertes.map((s) => (
        <p key={s.id} role="status" className="quiz-reprise">
          <span>
            <strong>Épreuve en cours :</strong> {s.titre}. Le temps continue de passer.
          </span>
          <Link href={`/eleve/examens/copie/${s.id}`} className="student-button student-button-primary">
            Reprendre
          </Link>
        </p>
      ))}
      {!autorise ? (
        <div className="student-empty-state quiz-ferme" role="status">
          <p>
            <strong>Réservé aux offres {await offresAvec("quiz_examens")}.</strong>
          </p>
          <p>Les examens blancs ne sont pas compris dans ton abonnement. Ton tuteur reste disponible.</p>
          <Link href="/eleve/offres" className="student-button student-button-primary">
            Voir les abonnements
          </Link>
        </div>
      ) : error ? (
        <p className="student-empty-state" role="alert">
          Les examens n’ont pas pu être chargés. Recharge la page.
        </p>
      ) : !examens.length ? (
        <p className="student-empty-state">Aucun examen blanc pour ta classe pour l’instant.</p>
      ) : (
        <ul className="student-resource-list quiz-matiere">
          {examens.map((e) => {
            // Rangé par l'administration : le titre reste, avec un cadenas.
            const termine = Boolean(e.ferme_le) && Date.parse(e.ferme_le) <= Date.now();
            const etat = e.published || termine ? etatExamen(e.ouvre_le, e.ferme_le) : "verrouille";
            const mienne = sessions?.find((s) => s.quiz_id === e.id && s.termine && Date.parse(s.started_at) >= Date.parse(e.ouvre_le));
            const resultat = essais?.find((x) => x.quiz_id === e.id && Date.parse(x.created_at) >= Date.parse(e.ouvre_le));
            const total = (e.quiz_questions as unknown as { count: number }[])[0]?.count ?? 0;
            const premium = !peut(e.subject_id, e.offre);
            const ferme = premium || etat !== "ouvert" || Boolean(mienne);
            const Icone = ferme ? Lock : e.giga ? MessageCircle : Timer;
            return (
              <li key={e.id} className="student-resource-row">
                <span className="student-resource-icon">
                  <Icone size={19} aria-hidden="true" />
                </span>
                <div className="student-resource-copy">
                  <strong>{e.title}</strong>
                  <span className="student-resource-meta">
                    <span>
                      {([e.subjects].flat()[0] as { name?: string } | undefined)?.name} · {dureeLisible(e.duree_minutes)}
                      {e.giga ? " · copie sur WhatsApp" : total ? ` · ${total} question${total > 1 ? "s" : ""}` : ""}
                    </span>
                    <span>
                      {premium
                        ? "Réservé à l’offre Premium"
                        : etat === "verrouille"
                        ? "Verrouillé. La date sera annoncée."
                        : etat === "avenir"
                        ? `Verrouillé. Ouvre le ${dateLisible(e.ouvre_le)}`
                        : etat === "ouvert"
                          ? mienne
                            ? `Copie rendue. Note le ${dateLisible(e.ferme_le)}`
                            : `Ouvert jusqu’au ${dateLisible(e.ferme_le)}`
                          : "Terminé"}
                    </span>
                    {resultat ? (
                      <Link href={`/eleve/quiz/resultat/${resultat.id}`} className="student-inline-link">
                        Ta note : {note(resultat.score)}/{note(resultat.total)}.{e.giga ? "" : " Voir la correction"}
                      </Link>
                    ) : null}
                    {resultat ? (
                      <Link href={`/eleve/examens/${e.id}/classement`} className="student-inline-link">
                        Voir ton rang
                      </Link>
                    ) : null}
                  </span>
                </div>
                {premium || etat === "ferme" || etat === "verrouille" ? null : (
                  <Link href={`/eleve/examens/${e.id}`} className="student-resource-open" aria-label={`Voir : ${e.title}`}>
                    Voir <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
