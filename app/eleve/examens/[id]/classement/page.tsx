import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { classer } from "@/lib/classement";
import { elevesInscrits, notesClasse, reglagesClassement } from "@/lib/classe-examens";
import { createAdminClient } from "@/lib/supabase/admin";
import RangEleve from "../../../RangEleve";
import { accesQuiz } from "../../../quiz/acces";

export const dynamic = "force-dynamic";

// Après la fermeture, et seulement pour les élèves notés. Giga examen : quand l'administration envoie les notes.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { userId, niveauId }] = await Promise.all([params, accesQuiz()]);
  if (!niveauId || !/^[0-9a-f-]{36}$/i.test(id)) redirect("/eleve/examens");
  const { data: examen } = await createAdminClient()
    .from("quiz")
    .select("title, giga, ferme_le, classement_le")
    .eq("id", id)
    .eq("level_id", niveauId)
    .maybeSingle();
  if (!examen?.ferme_le || Date.parse(examen.ferme_le) > Date.now() || (examen.giga && !examen.classement_le)) redirect("/eleve/examens");
  const [eleves, notes, reglages] = await Promise.all([elevesInscrits(niveauId), notesClasse(niveauId, id), reglagesClassement()]);
  const classement = eleves && notes ? classer(eleves, notes) : null;
  if (classement && !classement.lignes.some((l) => l.eleveId === userId)) redirect("/eleve/examens");

  return (
    <main className="quiz-page">
      <Link href="/eleve/examens" className="student-inline-link">
        <ArrowLeft size={16} aria-hidden="true" /> Tous les examens blancs
      </Link>
      <h1 className="quiz-titre">Classement</h1>
      <p className="quiz-consigne">{examen.title}</p>
      {classement ? (
        <RangEleve classement={classement} moiId={userId} visible={reglages?.public === true} />
      ) : (
        <p className="student-empty-state" role="alert">
          Le classement n’a pas pu être chargé. Recharge la page.
        </p>
      )}
    </main>
  );
}
