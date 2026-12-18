import Link from "next/link";
import { ArrowRight, ListChecks, Lock } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { nomLeconClassee, numeroLeconCanonique, type ProgrammeLecon } from "@/lib/lecons";
import { numeroInterneLecon, rangLecon } from "@/lib/ordre-lecons";
import { lireOrdreLecons } from "@/lib/lire-ordre-lecons";
import { offresAvec } from "@/lib/classe-examens";
import { estTerminaleD, ordreMatiereTerminaleD } from "@/lib/programme-terminale-d";
import { accesQuiz } from "./acces";
import "./quiz.css";

const ERREURS: Record<string, string> = {
  limite: "Tu as fait tous tes quiz du jour. Reviens demain !",
  indisponible: "Ce quiz n’a pas pu être corrigé. Réessaie dans un instant.",
};

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; type?: string }> }) {
  const { erreur, type } = await searchParams;
  const devoirs = type === "devoirs";
  const { supabase, userId, niveauId, autorise, peut } = await accesQuiz();

  const entete = (
    <header className="student-page-header">
      <div>
        <span className="student-page-eyebrow">Entraîne-toi</span>
        <h1 className="font-display text-3xl font-extrabold leading-tight">{devoirs ? "Devoirs" : "Quiz"}</h1>
        <p>Réponds, vois ta note et découvre les points à revoir.</p>
      </div>
      <Link href="/eleve/quiz/resultats" className="student-button student-button-secondary">
        Carnet de notes
      </Link>
    </header>
  );
  if (!autorise)
    return (
      <main className="quiz-page">
        {entete}
        <div className="student-empty-state quiz-ferme" role="status">
          <p>
            <strong>Réservé aux offres {await offresAvec("quiz_examens")}.</strong>
          </p>
          <p>Les quiz et devoirs ne sont pas compris dans ton abonnement. Ton tuteur reste disponible.</p>
          <Link href="/eleve/offres" className="student-button student-button-primary">
            Voir les abonnements
          </Link>
        </div>
      </main>
    );

  const [{ data: quiz, error }, { data: essais }, { data: programme }, { data: niveau }, ordre] = await Promise.all([
    createAdminClient()
      .from("quiz")
      .select("id, title, lecon, lecon_no, published, subject_id, offre, chrono_secondes, ouvre_le, ferme_le, subjects(name), quiz_questions(count)")
      .eq("level_id", niveauId ?? 0)
      .is("duree_minutes", null)
      .eq("devoir", devoirs)
      .order("title"),
    supabase
      .from("quiz_attempts")
      .select("id, quiz_id, score, total")
      .eq("student_id", userId)
      .order("created_at", { ascending: false })
      .limit(500),
    createAdminClient()
      .from("chapters")
      .select("subject_id, position, title")
      .eq("level_id", niveauId ?? 0)
      .not("validated_at", "is", null)
      .order("position")
      .limit(1000),
    createAdminClient().from("levels").select("name").eq("id", niveauId ?? 0).maybeSingle(),
    lireOrdreLecons(niveauId ?? 0),
  ]);

  const programmeParMatiere = new Map<number, ProgrammeLecon[]>();
  for (const chapitre of programme ?? []) {
    const liste = programmeParMatiere.get(chapitre.subject_id) ?? [];
    if (!liste.some((p) => p.numero === chapitre.position)) liste.push({ numero: chapitre.position, titre: chapitre.title });
    programmeParMatiere.set(chapitre.subject_id, liste);
  }
  const matieres = new Map<string, { id: string; titre: string; lecon: string | null; numero: number | null; questions: number; ouvert: boolean; premium: boolean; chrono: boolean; ferme: boolean }[]>();
  for (const q of quiz ?? []) {
    if (!peut(q.subject_id)) continue;
    const matiere = ([q.subjects].flat()[0] as { name?: string } | undefined)?.name ?? "Autres";
    const questions = (q.quiz_questions as unknown as { count: number }[])[0]?.count ?? 0;
    const positions = ordre.positions[q.subject_id] ?? {};
    const avecOrdre = Object.keys(positions).length > 0;
    const numero = avecOrdre ? numeroInterneLecon(q.lecon_no)
      : numeroLeconCanonique(q.lecon_no, q.lecon, null, programmeParMatiere.get(q.subject_id) ?? []);
    const ferme = Boolean(q.chrono_secondes && q.ferme_le && Date.parse(q.ferme_le) <= Date.now());
    const avenir = Boolean(q.chrono_secondes && q.ouvre_le && Date.parse(q.ouvre_le) > Date.now());
    matieres.set(matiere, [...(matieres.get(matiere) ?? []), {
      id: q.id, titre: q.title, lecon: numero === null ? null : nomLeconClassee(positions, numero, q.lecon),
      numero: numero === null ? null : rangLecon(positions, numero), questions,
      ouvert: q.published && !avenir && !ferme && peut(q.subject_id, q.offre), premium: !peut(q.subject_id, q.offre), chrono: Boolean(q.chrono_secondes), ferme,
    }]);
  }

  return (
    <main className="quiz-page">
      {entete}
      <nav aria-label="Types d’entraînement" className="mb-4 flex flex-wrap gap-2">
        <Link href="/eleve/quiz" aria-current={!devoirs ? "page" : undefined} className="student-button student-button-secondary">Quiz</Link>
        <Link href="/eleve/quiz?type=devoirs" aria-current={devoirs ? "page" : undefined} className="student-button student-button-secondary">Devoirs</Link>
      </nav>
      {erreur && ERREURS[erreur] ? (
        <p role="alert" className="quiz-alerte">
          {ERREURS[erreur]}
        </p>
      ) : null}
      {error ? (
        <p className="student-empty-state" role="alert">
          Les quiz n’ont pas pu être chargés. Recharge la page.
        </p>
      ) : matieres.size === 0 ? (
        <p className="student-empty-state">{devoirs ? "Aucun devoir pour ta classe pour l’instant." : "Aucun quiz pour ta classe pour l’instant."}</p>
      ) : (
        [...matieres]
          .sort(([a], [b]) => estTerminaleD(niveau?.name)
            ? ordreMatiereTerminaleD(a) - ordreMatiereTerminaleD(b) || a.localeCompare(b, "fr")
            : a.localeCompare(b, "fr"))
          .map(([matiere, liste]) => (
            <section key={matiere} className="quiz-matiere">
              <h2>{matiere}</h2>
              <ul className="student-resource-list">
                {[...liste].sort((a, b) => (a.numero ?? Number.MAX_SAFE_INTEGER) - (b.numero ?? Number.MAX_SAFE_INTEGER)).map((q) => {
                  const dernier = essais?.find((e) => e.quiz_id === q.id);
                  const verbe = q.chrono ? "Ouvrir le quiz" : dernier ? "Recommencer" : "Commencer";
                  return (
                    <li key={q.id} className="student-resource-row">
                      <span className="student-resource-icon">
                        {q.ouvert ? <ListChecks size={19} aria-hidden="true" /> : <Lock size={19} aria-hidden="true" />}
                      </span>
                      <div className="student-resource-copy">
                        <strong>{q.titre}</strong>
                        {q.lecon ? <span className="student-resource-meta [overflow-wrap:anywhere]">{q.lecon}</span> : null}
                        <span className="student-resource-meta">
                          <span>
                            {q.questions} question{q.questions > 1 ? "s" : ""}
                            {q.premium ? " · réservé à Premium" : q.ouvert ? q.chrono ? " · chronométré" : "" : q.ferme ? " · fermé" : " · verrouillé"}
                          </span>
                          {dernier ? (
                            <Link href={`/eleve/quiz/resultat/${dernier.id}`} className="student-inline-link">
                              Dernière note : {dernier.score}/{dernier.total}
                            </Link>
                          ) : null}
                        </span>
                      </div>
                      {q.ouvert || (q.chrono && q.ferme && !q.premium && !dernier) ? <Link
                        href={`/eleve/quiz/${q.id}`}
                        className="student-resource-open"
                        aria-label={`${verbe} : ${q.titre}`}
                      >
                        {verbe} <ArrowRight size={15} aria-hidden="true" />
                      </Link> : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
      )}
    </main>
  );
}

