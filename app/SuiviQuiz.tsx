import Link from "next/link";
import { matieresSpeciales, specialOuvre } from "@/lib/classe-examens";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  bilan,
  bilanLisible,
  derniersEssais,
  erreursLisibles,
  note,
  notionsFragiles,
  pasFaits,
  progres,
  type Epreuve,
  type Essai,
} from "@/lib/suivi-quiz";
import CarnetParcours, { type NoteCarnet } from "./CarnetParcours";
import "./suivi.css";

const jour = (d: string) =>
  new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Abidjan" });

const nomMatiere = (s: unknown) => ([s].flat()[0] as { name?: string } | null | undefined)?.name ?? "Autres";
const TENDANCES = { hausse: "En hausse", baisse: "En baisse", stable: "Stable" } as const;
const ESSAIS_MAX = 300;
const PAS_FAITS_MAX = 8;

/** Examens manqués et quiz jamais faits. null : la liste n'a pas pu être lue. */
async function epreuvesPasFaites(eleveId: string, essais: Essai[]): Promise<Epreuve[] | null> {
  const [supabase, admin] = [await createClient(), createAdminClient()];
  const { data: eleve } = await supabase.from("profiles").select("level_id, created_at").eq("id", eleveId).maybeSingle();
  if (!eleve) return null;
  const [{ data: quiz, error }, { data: sessions, error: refus }, { data: offre, error: sansOffre }, speciales] = await Promise.all([
    admin
      .from("quiz")
      .select("id, title, subject_id, offre, published, duree_minutes, giga, created_at, ouvre_le, ferme_le, classement_le, subjects(name)")
      .eq("level_id", eleve.level_id ?? 0)
      .eq("published", true),
    admin.from("examen_sessions").select("quiz_id").eq("student_id", eleveId),
    // Par la session, un parent obtiendrait toujours « gratuit » pour son enfant.
    admin.rpc("current_tier", { p_user: eleveId }),
    matieresSpeciales(eleveId, "quiz_examens"),
  ]);
  if (error || refus || sansOffre) return null;
  const liste = pasFaits(
    quiz.map((q) => ({
      id: q.id,
      titre: q.title,
      matiere: nomMatiere(q.subjects),
      matiereId: q.subject_id,
      offre: q.offre,
      publie: q.published,
      examen: q.duree_minutes !== null,
      giga: q.giga,
      creeLe: q.created_at,
      ouvreLe: q.ouvre_le,
      fermeLe: q.ferme_le,
      notesLe: q.classement_le,
    })),
    new Set([...essais.map((e) => e.quizId ?? ""), ...sessions.map((s) => s.quiz_id ?? "")]),
    // Même règle que examen_autorise dans la base.
    (matiere, sujet) => offre === "premium" || (offre === "standard" && sujet !== "premium") || specialOuvre(speciales, matiere, sujet),
    eleve.created_at,
  );
  if (essais.length < ESSAIS_MAX || !liste.length) return liste;
  // Très actif : un essai plus ancien que ceux affichés compte aussi comme fait.
  const { data: anciens, error: illisible } = await supabase
    .from("quiz_attempts")
    .select("quiz_id")
    .eq("student_id", eleveId)
    .in("quiz_id", liste.map((e) => e.id));
  return illisible ? null : liste.filter((e) => !anciens.some((a) => a.quiz_id === e.id));
}

function PasFaits({ liste, pour, devoirs }: { liste: Epreuve[] | null; pour: "eleve" | "parent"; devoirs?: boolean }) {
  const examens = liste?.filter((e) => e.examen).length ?? 0;
  const quiz = (liste?.length ?? 0) - examens;
  const reste = (liste?.length ?? 0) - PAS_FAITS_MAX;
  return (
    <section className="suivi-carte">
      <h2>{devoirs ? "Quiz à faire et examens manqués" : "Pas faits"}</h2>
      {!liste ? (
        <p>Cette liste n’a pas pu être chargée.</p>
      ) : !liste.length ? (
        <p>{pour === "eleve" ? "Tu n’as rien sauté." : devoirs ? "Aucun quiz à faire ni examen blanc manqué pour le moment." : "Rien n’a été sauté."}</p>
      ) : (
        <>
          <p className="suivi-resume">
            {[
              examens ? `${examens} examen${examens > 1 ? "s" : ""} manqué${examens > 1 ? "s" : ""}` : "",
              quiz ? `${quiz} quiz pas encore fait${quiz > 1 ? "s" : ""}` : "",
            ].filter(Boolean).join(", ")}
          </p>
          <ul className="suivi-essais">
            {liste.slice(0, PAS_FAITS_MAX).map((e) => (
              <li key={e.id}>
                <div>
                  {pour === "eleve" && !e.examen ? <Link href={`/eleve/quiz/${e.id}`}>{e.titre}</Link> : <strong>{e.titre}</strong>}
                  <small>{e.examen ? "Examen blanc" : "Quiz"} · {e.matiere}{e.examen && e.fermeLe ? ` · fermé le ${jour(e.fermeLe)}` : ""}</small>
                </div>
              </li>
            ))}
          </ul>
          {reste > 0 ? <p className="suivi-aide">et {reste} autre{reste > 1 ? "s" : ""}</p> : null}
        </>
      )}
    </section>
  );
}

/**
 * Résultats d'un élève. La lecture passe par la session de la personne connectée :
 * la base ne rend que les essais de l'élève lui-même ou de l'enfant lié à ce parent.
 */
export default async function SuiviQuiz({ eleveId, pour, devoirs = false }: {
  eleveId: string;
  pour: "eleve" | "parent";
  devoirs?: boolean;
}) {
  // Corrige d'abord les examens abandonnés dont le temps est écoulé (la page a déjà vérifié le lien avec l'élève).
  if (!devoirs) await createAdminClient().rpc("examen_cloturer", { p_student: eleveId });
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("quiz_attempts")
    .select("id, quiz_id, quiz_title, score, total, created_at, examen, bilan, subjects(name)")
    .eq("student_id", eleveId)
    .order("created_at", { ascending: false })
    .limit(ESSAIS_MAX);
  if (error)
    return <p role="alert" className="suivi-vide">{devoirs ? "Les devoirs n’ont pas pu être chargés. Rechargez la page." : "Les résultats n’ont pas pu être chargés. Recharge la page."}</p>;

  const essais: Essai[] = (data ?? []).map((e) => ({
    id: e.id,
    quizId: e.quiz_id,
    titre: e.quiz_title ?? "Quiz",
    matiere: nomMatiere(e.subjects),
    score: e.score,
    total: e.total,
    date: e.created_at,
    examen: e.examen,
    bilan: e.bilan,
  }));
  const [{data:carnet, error:carnetErreur},manques] = await Promise.all([
    supabase.rpc("carnet_parcours_notes", {p_eleve:eleveId}),
    epreuvesPasFaites(eleveId, essais),
  ]);
  const donneesCarnet = (!carnetErreur && Array.isArray(carnet) ? carnet : []).map((n:NoteCarnet)=>({...n,points:Number(n.points),maximum:Number(n.maximum)}));
  const notes = donneesCarnet.length ? <CarnetParcours notes={donneesCarnet}/> : null;
  if (devoirs) return <div className="suivi">{notes}<PasFaits liste={manques} pour={pour} devoirs /></div>;
  if (essais.length === 0)
    return (
      <div className="suivi">
        {notes}
        <p className="suivi-vide">
          {pour === "eleve"
            ? "Tu n’as pas encore fait de quiz ni d’examen blanc. Ta note et tes progrès s’afficheront ici."
            : "Aucun quiz ni examen blanc fait pour l’instant. Les notes et les progrès s’afficheront ici."}
        </p>
        {manques?.length ? <PasFaits liste={manques} pour={pour} /> : null}
      </div>
    );

  const notions = notionsFragiles(essais).slice(0, 10);
  const b = bilan(essais);
  const ecarts = progres(essais);
  const sur20 = (e: Essai) => (e.score / e.total) * 20;
  const courbe = essais.filter((e) => e.total > 0).slice(0, 10).reverse();
  const moyenneDe = (matiere: string, examen: boolean) => {
    const liste = derniersEssais(essais).filter((e) => e.matiere === matiere && Boolean(e.examen) === examen && e.total > 0);
    return liste.length ? `${note(liste.reduce((s, e) => s + sur20(e), 0) / liste.length)}` : "–";
  };

  return (
    <div className="suivi">
      {notes}
      <dl className="suivi-chiffres">
        <div>
          <dt>{notes ? "Moyenne quiz et examens" : "Moyenne"}</dt>
          <dd>{note(b.moyenne ?? 0)}<small>/20</small></dd>
        </div>
        <div>
          <dt>Épreuves</dt>
          <dd>{b.quiz}</dd>
        </div>
        <div>
          <dt>Essais</dt>
          <dd>{b.essais}</dd>
        </div>
      </dl>
      <p className="suivi-aide">La moyenne compte la dernière note de chaque quiz et de chaque examen blanc.</p>

      {courbe.length > 1 ? (
        <section className="suivi-carte">
          <h2>{pour === "eleve" ? "Ma progression" : "Progression"}</h2>
          <ol className="suivi-courbe" aria-label="Dernières notes sur 20, de la plus ancienne à la plus récente">
            {courbe.map((e) => (
              <li key={e.id} title={`${e.titre}, ${jour(e.date)}`}>
                <strong>{note(sur20(e))}</strong>
                <span aria-hidden="true"><i style={{ height: `${Math.max(2, sur20(e) * 5)}%` }} /></span>
                <small>{jour(e.date).replace(/ \d{4}$/, "")}</small>
              </li>
            ))}
          </ol>
          <p className="suivi-aide">Les {courbe.length} dernières notes, sur 20.</p>
        </section>
      ) : null}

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
            <p className="suivi-aide">Une notion disparaît de la liste quand l’épreuve est refaite sans erreur dessus.</p>
          </>
        ) : (
          <p>{pour === "eleve" ? "Rien à revoir pour l’instant. Continue !" : "Rien à revoir pour l’instant."}</p>
        )}
      </section>

      <PasFaits liste={manques} pour={pour} />

      <section className="suivi-carte">
        <h2>Relevé par matière</h2>
        <div className="suivi-releve">
          <table>
            <thead>
              <tr><th scope="col">Matière</th><th scope="col">Quiz</th><th scope="col">Examens</th><th scope="col">Moyenne</th></tr>
            </thead>
            <tbody>
              {b.matieres.map((m) => (
                <tr key={m.matiere}>
                  <th scope="row">
                    {m.matiere}
                    {erreursLisibles(m) ? <small>{erreursLisibles(m)}</small> : null}
                  </th>
                  <td>{moyenneDe(m.matiere, false)}</td>
                  <td>{moyenneDe(m.matiere, true)}</td>
                  <td>
                    <strong>{note(m.moyenne)}/20</strong>
                    {m.tendance ? <small className={`est-${m.tendance}`}>{TENDANCES[m.tendance]}</small> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="suivi-aide">
          Les réponses fausses et sautées sont celles du dernier essai de chaque épreuve. « En hausse » ou « En baisse » compare les notes récentes aux notes d’avant.
        </p>
      </section>

      <section className="suivi-carte">
        <h2>Derniers résultats</h2>
        <ul className="suivi-essais">
          {essais.slice(0, 20).map((e) => {
            const ecart = ecarts.get(e.id) ?? null;
            return (
              <li key={e.id}>
                <div>
                  {pour === "eleve" ? <Link href={`/eleve/quiz/resultat/${e.id}`}>{e.titre}</Link> : <strong>{e.titre}</strong>}
                  <small>{e.examen ? "Examen blanc · " : ""}{e.matiere} · {jour(e.date)}</small>
                  {e.bilan ? <small>{bilanLisible(e.bilan)}</small> : null}
                </div>
                <div>
                  <strong>{note(e.score)}/{note(e.total)}</strong>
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
