import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Lock, MessageCircle } from "lucide-react";
import { dateLisible, dureeLisible, etatExamen } from "@/lib/examens";
import { createAdminClient } from "@/lib/supabase/admin";
import Maths from "../../tuteur/Maths";
import { accesQuiz } from "../../quiz/acces";
import BoutonCorriger from "../../quiz/BoutonCorriger";
import { commencerExamen } from "../actions";
import "../../quiz/quiz.css";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { userId, niveauId, autorise, peut }] = await Promise.all([params, accesQuiz()]);
  if (!autorise || !/^[0-9a-f-]{36}$/i.test(id)) redirect("/eleve/examens");
  const admin = createAdminClient();
  const { data: examen } = await admin
    .from("quiz")
    .select("id, title, subject_id, offre, duree_minutes, giga, ouvre_le, ferme_le, communique, quiz_questions(count)")
    .eq("id", id)
    .eq("published", true)
    .eq("level_id", niveauId ?? 0)
    .not("duree_minutes", "is", null)
    .maybeSingle();
  if (!examen || !peut(examen.subject_id, examen.offre)) redirect("/eleve/examens");
  const total = (examen.quiz_questions as unknown as { count: number }[])[0]?.count ?? 0;
  const etat = etatExamen(examen.ouvre_le, examen.ferme_le);
  if (etat === "ferme") redirect("/eleve/examens?erreur=ferme");
  // Le sujet n'est lu dans la base qu'une fois l'examen ouvert : avant, il ne peut pas arriver dans la page.
  const { data: sujet } =
    examen.giga && etat === "ouvert"
      ? await admin.from("quiz").select("sujet").eq("id", examen.id).maybeSingle()
      : { data: null };
  const { data: sessions } = await admin
    .from("examen_sessions")
    .select("id, termine, started_at")
    .eq("student_id", userId)
    .eq("quiz_id", examen.id);
  const rendue = (sessions ?? []).some((s) => s.termine && Date.parse(s.started_at) >= Date.parse(examen.ouvre_le));

  return (
    <main className="quiz-page">
      <Link href="/eleve/examens" className="student-inline-link">
        <ArrowLeft size={16} aria-hidden="true" /> Tous les examens blancs
      </Link>
      <h1 className="quiz-titre">{examen.title}</h1>
      <p className="quiz-consigne">
        {dureeLisible(examen.duree_minutes)}
        {total ? ` · ${total} question${total > 1 ? "s" : ""}` : ""} · ferme le {dateLisible(examen.ferme_le)}
      </p>
      {examen.communique ? (
        <section className="quiz-carte examen-communique">
          <h2>Communiqué</h2>
          <p>{examen.communique}</p>
        </section>
      ) : null}
      {sujet?.sujet ? (
        <>
          <section className="examen-exercice examen-sujet-ecrit">
            <h2>Sujet</h2>
            <p>
              <Maths texte={sujet.sujet} />
            </p>
          </section>
          <section className="quiz-carte examen-communique">
            <h2>Déposer ta copie</h2>
            <ol className="quiz-notions examen-etapes">
              <li>Compose sur feuille et écris ton nom sur chaque page.</li>
              <li>Prends tes pages en photo, bien lisibles.</li>
              <li>Appuie sur le bouton, envoie tes photos, puis quitte le groupe.</li>
            </ol>
            <p>
              Dépose avant le {dateLisible(examen.ferme_le)} : après, le lien ne marche plus. Dans un groupe, les autres membres
              voient ton numéro et ta copie.
            </p>
            <a href={`/eleve/examens/${examen.id}/groupe`} target="_blank" rel="noopener noreferrer" className="student-button student-button-primary">
              <MessageCircle size={17} aria-hidden="true" /> Déposer ma copie sur WhatsApp
            </a>
          </section>
        </>
      ) : null}
      {etat === "avenir" ? (
        <p role="status" className="quiz-reprise">
          <span>
            <Lock size={16} aria-hidden="true" className="examen-cadenas" /> <strong>Sujet verrouillé.</strong> Il s’ouvre le{" "}
            {dateLisible(examen.ouvre_le)}. Reviens à cette heure-là.
          </span>
        </p>
      ) : examen.giga ? null : rendue ? (
        <p role="status" className="quiz-reprise">
          <span>
            <strong>Ta copie est rendue.</strong> Ta note et la correction s’affichent le {dateLisible(examen.ferme_le)}.
          </span>
        </p>
      ) : (
        <>
          <section className="quiz-carte">
            <h2>Avant de commencer</h2>
            <ul className="quiz-notions">
              <li>Prépare une feuille de brouillon : les questions demandent de vrais calculs.</li>
              <li>Le temps démarre dès que tu appuies sur « Commencer » et ne s’arrête pas, même si tu fermes la page.</li>
              <li>Tu ne peux composer qu’une seule fois.</li>
              <li>Tes réponses s’enregistrent au fur et à mesure. Tu peux revenir et continuer.</li>
              <li>À la fin du temps, ou à la fermeture de l’examen, ta copie est rendue automatiquement.</li>
            </ul>
          </section>
          <form action={commencerExamen} className="quiz-actions">
            <input type="hidden" name="examen" value={examen.id} />
            <BoutonCorriger texte="Commencer" attente="Préparation…" />
          </form>
        </>
      )}
    </main>
  );
}
