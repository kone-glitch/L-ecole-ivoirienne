import Link from "next/link";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import Maths from "../../../tuteur/Maths";
import { accesQuiz } from "../../../quiz/acces";
import { commencerRedige } from "../actions";
import Copie from "./Copie";
import "../../../quiz/quiz.css";

export const dynamic = "force-dynamic";

export default async function Page({params}: {params: Promise<{id: string}>}) {
  const [{id},{userId,niveauId}] = await Promise.all([params,accesQuiz()]);
  if (!/^[\da-f-]{36}$/i.test(id)) redirect("/eleve/examens");
  const admin = createAdminClient();
  const {data: autorise} = await admin.rpc("examen_redige_acces", {p_student:userId,p_quiz:id});
  if (autorise !== true) redirect("/eleve/examens/" + id);
  const [{data:q},{data:copie}] = await Promise.all([
    admin.from("quiz").select("title,ouvre_le,ferme_le,duree_minutes")
      .eq("id",id).eq("level_id",niveauId ?? 0).eq("published",true).maybeSingle(),
    admin.from("examens_rediges_copies").select("id, sujet, copie, revision, expire_le, rendu_le")
      .eq("quiz_id",id).eq("student_id",userId).maybeSingle(),
  ]);
  if (!q?.ouvre_le || !q.ferme_le) redirect("/eleve/examens");
  const maintenant = Date.now();
  const ouvert = Date.parse(q.ouvre_le) <= maintenant && Date.parse(q.ferme_le) > maintenant;
  const enCours = copie && !copie.rendu_le && Date.parse(copie.expire_le) > maintenant && ouvert;
  return <main className="quiz-page">
    <Link href="/eleve/examens">Retour aux examens</Link>
    <h1 className="quiz-titre">{q.title}</h1>
    {enCours ? <>
      <section className="quiz-carte"><h2>Sujet</h2><div className="whitespace-pre-wrap"><Maths texte={copie.sujet}/></div></section>
      <Copie id={copie.id} copie={copie.copie} revision={copie.revision} echeance={Date.parse(copie.expire_le)} maintenant={maintenant}/>
    </> : copie ? (
      <section className="quiz-carte">
        <h2>Épreuve terminée</h2>
        <p>{copie.copie.trim() ? "Ta copie enregistrée sera corrigée par l’enseignant sur 20." : "Aucune réponse n’a été enregistrée."}</p>
        <Link href="/eleve/quiz/resultats">Ouvrir mon carnet de notes</Link>
      </section>
    ) : ouvert ? (
      <form action={commencerRedige} className="quiz-carte">
        <input name="examen" type="hidden" value={id}/>
        <p>Tu as {q.duree_minutes} minutes au maximum. Tes réponses sont rédigées en ligne et corrigées par l’enseignant.</p>
        <button className="student-button student-button-primary" type="submit">Commencer l’examen</button>
      </form>
    ) : <p>Le sujet n’est pas ouvert.</p>}
  </main>;
}
