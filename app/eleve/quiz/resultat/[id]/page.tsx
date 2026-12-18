import { Fragment } from "react";
import AvisDashboardSummary from "../../../../AvisDashboardSummary";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Check, X } from "lucide-react";
import { dureeLisible } from "@/lib/examens";
import { appreciation, notionsARevoir, type LigneResultat } from "@/lib/quiz";
import Maths from "../../../tuteur/Maths";
import { accesQuiz } from "../../acces";
import { bilanLisible, note, type BilanCopie, type TypeNote } from "@/lib/suivi-quiz";
import Exercice from "../../Exercice";
import BoutonCopie from "../../../telechargements/BoutonCopie";
import { copieDe } from "@/lib/copie-eleve";
import "../../quiz.css";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { supabase, userId }] = await Promise.all([params, accesQuiz()]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/eleve/quiz");
  const { data: essai } = await supabase
    .from("quiz_attempts")
    .select("quiz_id, quiz_title, score, total, detail, bilan, examen, categorie_note, quiz_chrono_session_id, duree_secondes, created_at, visible_le")
    .eq("id", id)
    .eq("student_id", userId)
    .maybeSingle();
  if (!essai) redirect("/eleve/quiz");
  // Les sujets d'examen gardent leurs intitulés sans indication de leçon.
  const { data: quiz } = essai.quiz_id && !essai.examen
    ? await supabase.from("quiz").select("lecon, lecon_no, subjects(name)").eq("id", essai.quiz_id).maybeSingle()
    : { data: null };
  const devoir = (essai.categorie_note as TypeNote) === "devoir";
  const matiere = ([quiz?.subjects].flat()[0] as { name?: string } | undefined)?.name;
  const detail = (essai.detail ?? []) as LigneResultat[];
  const copie = await copieDe(supabase, userId, id);
  const bilan = essai.bilan as BilanCopie | null;
  // Le corrigé est effacé 30 jours après l'épreuve ou la fermeture ; le bilan reste. Un giga examen n'a jamais de bilan.
  const efface = !detail.length && Boolean(bilan);
  const notions = efface
    ? Object.entries(bilan!.notions).sort((a, b) => b[1] - a[1]).map(([n]) => n)
    : notionsARevoir(detail);
  const effaceLe = new Date(Math.max(Date.parse(essai.created_at), Date.parse(essai.visible_le ?? "") || 0) + 30 * 86_400_000);
  const jusquAu = effaceLe.toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Africa/Abidjan" });
  const pointsExercice = (texte: string) =>
    detail.reduce((n, l) => n + (l.exercice === texte ? Number(l.points ?? 1) : 0), 0);

  return (
    <main className="quiz-page">
      <Link href={essai.examen ? "/eleve/examens" : devoir ? "/eleve/quiz?type=devoirs" : "/eleve/quiz"} className="student-inline-link">
        <ArrowLeft size={16} aria-hidden="true" /> {essai.examen ? "Tous les examens blancs" : devoir ? "Tous les devoirs" : "Tous les quiz"}
      </Link>
      <h1 className="quiz-titre">{essai.quiz_title}</h1>
      {essai.examen && essai.duree_secondes ? (
        <p className="quiz-consigne">Examen blanc · temps utilisé : {dureeLisible(Math.ceil(essai.duree_secondes / 60))}</p>
      ) : null}
      <section className="quiz-note" aria-label="Ta note">
        <strong>
          {note(essai.score)}
          <small>/{note(essai.total)}</small>
        </strong>
        <div>
          {/* Ces phrases renvoient au corrigé : elles n'ont plus de sens une fois qu'il est effacé. */}
          {efface ? null : <p>{appreciation(essai.score, essai.total)}</p>}
          {bilan ? <p>{bilanLisible(bilan)}</p> : null}
        </div>
      </section>

      <Link href="/eleve/quiz/resultats" className="student-inline-link">Voir ma moyenne et mon carnet de notes</Link>

      {notions.length > 0 ? (
        <section className="quiz-carte">
          <h2>À revoir</h2>
          <ul className="quiz-notions">
            {notions.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {efface ? (
        <p role="status" className="quiz-reprise">
          <span>
            <strong>Le corrigé n’est plus en ligne.</strong> Un corrigé est gardé 30 jours. Ta note et tes points à revoir sont gardés. Si tu avais
            téléchargé le corrigé, il est dans <Link href="/eleve/telechargements" className="font-bold underline">Mes téléchargements</Link>, sur
            l’appareil que tu avais utilisé.
          </span>
        </p>
      ) : detail.length && copie ? (
        <p className="quiz-reprise">
          <span>
            <strong>Télécharge ton corrigé : il reste ici 30 jours</strong>
            {effaceLe.getTime() > Date.now() ? `, jusqu’au ${jusquAu}` : ""}. Ta note, elle, reste toujours.
          </span>
        </p>
      ) : null}
      <div className="quiz-actions">
        {essai.quiz_id && !essai.examen && !essai.quiz_chrono_session_id ? (
          <Link href={`/eleve/quiz/${essai.quiz_id}`} className="student-button student-button-primary">
            Recommencer
          </Link>
        ) : null}
        {copie ? (
          <>
            <Link href={`/eleve/tuteur?copie=${id}`} className={`student-button ${essai.examen ? "student-button-primary" : "student-button-secondary"}`}>
              {essai.examen ? "M’expliquer tout l’examen" : devoir ? "M’expliquer ce devoir" : "M’expliquer ce quiz"}
            </Link>
            <BoutonCopie
              id={id}
              eleve={userId}
              titre={essai.quiz_title}
              matiere={matiere} numero={quiz?.lecon_no} lecon={quiz?.lecon ?? undefined}
              libelle={detail.length ? "Télécharger le sujet et le corrigé" : "Télécharger le sujet"}
            />
          </>
        ) : null}
      </div>

      {detail.length ? <h2 className="quiz-sous-titre">Correction</h2> : null}
      <div className="quiz-questions">
        {detail.map((l, i) => {
          const juste = l.choisi === l.correct;
          return (
            <Fragment key={i}>
            {l.exercice && l.exercice !== detail[i - 1]?.exercice ? (
              <Exercice texte={l.exercice} points={pointsExercice(l.exercice)} />
            ) : null}
            <section className="quiz-carte">
              <p className={`quiz-verdict ${juste ? "est-juste" : "est-faux"}`}>
                {juste ? <Check size={17} aria-hidden="true" /> : <X size={17} aria-hidden="true" />}
                Question {i + 1} : {juste ? "juste" : l.choisi === null ? "sans réponse" : "faux"}
              </p>
              <div className="quiz-enonce">
                <Maths texte={l.question} />
              </div>
              {l.ecrite ? <p className="quiz-enonce">Ta réponse : {l.reponse_saisie || "sans réponse"}</p> : null}
              <ul className="quiz-corrige">
                {(l.ecrite ? l.choix.slice(0, 1) : l.choix).map((choix, n) => (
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
              <Link href={`/eleve/tuteur?copie=${id}&q=${i + 1}`} className="student-inline-link quiz-expliquer">
                M’expliquer cette question en détail
              </Link>
            </section>
            </Fragment>
          );
        })}
      </div>
      <AvisDashboardSummary />
    </main>
  );
}
