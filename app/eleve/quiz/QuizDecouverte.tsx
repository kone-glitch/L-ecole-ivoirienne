import Link from "next/link";
import { ArrowRight, ListChecks, Lock } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import type { accesQuiz } from "./acces";
import { lignesQuizDecouverte, type QuizPret, type QuizLie, type LeconDecouverte } from "@/lib/quiz-decouverte-affichage";

export default async function QuizDecouverte({ supabase }: Pick<Awaited<ReturnType<typeof accesQuiz>>, "supabase">) {
  const [lecons, disponibles] = await Promise.all([
    supabase.rpc("bibliotheque_decouverte").select("id,titre,matiere"),
    supabase.rpc("quiz_chrono_disponibles"),
  ]);
  const cours = (lecons.data ?? []) as LeconDecouverte[];
  // Seulement les métadonnées des quiz des cours déjà autorisés par la base.
  const liens = cours.length ? await createAdminClient().from("parcours_lecons")
    .select("ressource_id,quiz(id,title,published,offre,ouvre_le,ferme_le)")
    .lte("publication_effective",new Date().toISOString())
    .in("ressource_id",cours.map(c=>c.id)) : { data: [], error: null };
  const rows = lignesQuizDecouverte(cours, (liens.data ?? []) as unknown as QuizLie[], (disponibles.data ?? []) as QuizPret[]);
  return (
    <section aria-label="Quiz des leçons gratuites" className="student-library-group">
      <h2 className="font-semibold">Quiz des leçons gratuites</h2>
      <p>Termine la séance 3 d’une leçon pour ouvrir son quiz.</p>
      {lecons.error || disponibles.error || liens.error
        ? <p role="alert">Certains quiz gratuits n’ont pas pu être chargés. Recharge la page pour réessayer.</p>
        : !rows.length ? <p className="student-empty-state">Aucun quiz publié pour tes leçons découvertes.</p> : null}
      {rows.length ? <ul className="student-resource-list">
        {rows.map(q => <li key={q.id} className="student-resource-row">
          <span className="student-resource-icon">{q.pret ? <ListChecks size={19} aria-hidden="true" /> : <Lock size={19} aria-hidden="true" />}</span>
          <div className="student-resource-copy">
            <strong>{q.titre}</strong>
            <span className="student-resource-meta">{q.matiere} · {q.lecon}</span>
            {!q.pret ? <span className="student-resource-meta">{q.message}</span> : null}
          </div>
          {q.pret
            ? <Link href={"/eleve/quiz/"+q.id} prefetch={false} className="student-resource-open">Ouvrir le quiz <ArrowRight size={15} aria-hidden="true" /></Link>
            : q.cours ? <Link href={"/eleve/cours?id="+q.cours} prefetch={false} className="student-resource-open">Voir la leçon <ArrowRight size={15} aria-hidden="true" /></Link> : null}
        </li>)}
      </ul> : null}
    </section>
  );
}
