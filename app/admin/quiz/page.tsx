import Link from "next/link";
import { requireAdminPermission } from "@/lib/admin-access";
import { dureeLisible, etatExamen } from "@/lib/examens";
import { nomMatierePC, positionsAfficheesPC } from "@/lib/blocs-physique-chimie";
import { nomLeconClassee, sansNumeroLecon } from "@/lib/lecons";
import { ecrireQuiz } from "@/lib/quiz";
import { createAdminClient } from "@/lib/supabase/admin";
import { publierQuiz, reglerChronoQuiz, supprimerQuiz } from "./actions";
import ChoixClasseMatiere from "../ChoixClasseMatiere";
import FormulaireQuiz from "./FormulaireQuiz";

const ETATS = { avenir: "Programmé", ouvert: "Ouvert", ferme: "Terminé" };
const nom = (lien: unknown) => ([lien].flat()[0] as { name?: string } | undefined)?.name ?? "";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; ok?: string; id?: string; classe?: string; matiere?: string }>;
}) {
  const params = await searchParams;
  const { erreur, ok, id } = params;
  const numero = (v?: string) => (/^[1-9]\d{0,5}$/.test(v ?? "") ? Number(v) : null);
  const [classe, matiere] = [numero(params.classe), numero(params.matiere)];
  await requireAdminPermission("content:manage");
  const admin = createAdminClient();
  let requete = admin
    .from("quiz")
    .select("id, title, lecon, lecon_no, level_id, subject_id, published, offre, duree_minutes, chrono_secondes, giga, sujet, ouvre_le, ferme_le, levels(name), subjects(name), quiz_questions(count)")
    .order("created_at", { ascending: false })
    .limit(300);
  if (classe) requete = requete.eq("level_id", classe);
  if (matiere) requete = requete.eq("subject_id", matiere);
  const [{ data: niveaux }, { data: matieres }, { data: liens }, { data: liste, error }] = await Promise.all([
    admin.from("levels").select("id, name, code").order("id"),
    admin.from("subjects").select("id, name, slug").order("name"),
    admin.from("level_subjects").select("level_id, subject_id"),
    requete,
  ]);

  const numerotes = (liste ?? []).filter(q => !q.duree_minutes && q.lecon_no != null && q.level_id && q.subject_id);
  const uniques = (ids: number[]) => [...new Set(ids)];
  const rangs = new Map<string, Record<number,number>>();
  if (numerotes.length) {
    const classes = uniques(numerotes.map(q=>q.level_id));
    const matieresQuiz = uniques(numerotes.map(q=>q.subject_id));
    // La numérotation affichée dépend aussi des leçons sans quiz.
    // Charger le programme entier pour chaque couple, et non seulement les leçons listées.
    const taille = 500;
    for (let debut=0;;debut+=taille) {
      const {data, error} = await admin.from("ordre_lecons").select("level_id,subject_id,lecon_no,position")
        .in("level_id",classes).in("subject_id",matieresQuiz)
        .order("level_id").order("subject_id").order("lecon_no").range(debut,debut+taille-1);
      if (error) { rangs.clear(); break; }
      for (const o of data ?? []) {
        const cle=o.level_id+":"+o.subject_id;
        const positions=rangs.get(cle) ?? {};
        positions[o.lecon_no]=o.position;
        rangs.set(cle,positions);
      }
      if ((data?.length ?? 0)<taille) break;
    }
  }
  const choisi = liste?.find((q) => q.id === id);
  const { data: questions } = choisi
    ? await admin
        .from("quiz_questions")
        .select("question, choices, correct_index, explanation, notion, points, exercice")
        .eq("quiz_id", choisi.id)
        .order("position")
    : { data: null };
  const texte = ecrireQuiz(
    (questions ?? []).map((q) => ({
      question: q.question,
      choix: q.choices as string[],
      correct: q.correct_index,
      explication: q.explanation ?? "",
      notion: q.notion ?? "",
      // Les points ne sont écrits que s'ils diffèrent de la valeur par défaut.
      points: Number(q.points) === 1 ? undefined : Number(q.points),
      exercice: q.exercice ?? undefined,
    })),
  );

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <header className="mb-6">
        <h1 className="font-display text-3xl font-bold leading-tight">Quiz et examens blancs</h1>
        <p className="mt-1 text-slate-600">Tout est enregistré verrouillé : les élèves de la classe voient le titre avec un cadenas. Vous déverrouillez à tout moment.</p>
        <Link href="/admin/classements" className="mt-2 inline-block text-sm text-emerald-700 underline">Listes de classe et classements</Link>
      </header>
      {erreur && <p role="alert" className="mb-4 rounded bg-red-50 p-3 text-red-700">{erreur}</p>}
      {ok && <p role="status" className="mb-4 rounded bg-emerald-50 p-3 text-emerald-700">{ok}</p>}
      {error && <p role="alert" className="mb-4 rounded bg-red-50 p-3 text-red-700">Les quiz n’ont pas pu être chargés.</p>}

      <section className="mb-10">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{choisi ? "Modifier" : "Nouveau"}</h2>
          {choisi && <Link href="/admin/quiz" className="text-sm text-emerald-700 underline">Créer un nouveau</Link>}
        </div>
        {choisi?.chrono_secondes ? <p className="text-sm text-slate-600">Quiz programmé : pour modifier ses questions, créez un nouveau quiz.</p> : <FormulaireQuiz
          key={choisi?.id ?? `nouveau-${liste?.length ?? 0}`}
          niveaux={niveaux ?? []}
          matieres={matieres ?? []}
          liens={liens ?? []}
          quiz={
            choisi
              ? { id: choisi.id, title: choisi.title, lecon: choisi.lecon ?? "", lecon_no: choisi.lecon_no, level_id: choisi.level_id, subject_id: choisi.subject_id, offre: choisi.offre, duree: choisi.duree_minutes, giga: choisi.giga, sujet: choisi.sujet ?? "", texte }
              : undefined
          }
        />}
        {!choisi?.duree_minutes && choisi?.lecon_no != null && (
          <form action={reglerChronoQuiz} className="mt-5 grid gap-3 rounded-lg border p-4">
            <input type="hidden" name="id" value={choisi.id} />
            <h3 className="font-semibold">Programmer le quiz de cette leçon</h3>
            <p className="text-sm text-slate-600">Horaires de Côte d’Ivoire. Le chrono individuel démarre seulement quand l’élève clique sur « Commencer ». Les élèves passent le quiz après son déverrouillage.</p>
            <label>Durée (minutes) <input required type="number" name="duree" min={1} max={120} defaultValue={choisi.chrono_secondes ? Math.floor(choisi.chrono_secondes/60) : 10} className="rounded border p-2" /></label>
            <label>Ouvre le <input required type="datetime-local" name="ouvre" defaultValue={choisi.ouvre_le?.slice(0,16)} className="rounded border p-2" /></label>
            <label>Ferme le <input required type="datetime-local" name="ferme" defaultValue={choisi.ferme_le?.slice(0,16)} className="rounded border p-2" /></label>
            <label className="flex items-center gap-2"><input type="checkbox" name="gratuit" value="oui" defaultChecked={choisi.offre === "gratuit"} /> Gratuit si la leçon est accessible en découverte</label>
            <button className="justify-self-start rounded bg-emerald-700 px-4 py-2 text-white">Enregistrer la programmation</button>
          </form>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Enregistrés ({liste?.length ?? 0})</h2>
        <form className="mb-4 grid items-end gap-3 sm:grid-cols-3">
          <ChoixClasseMatiere key={`${classe}-${matiere}`} niveaux={niveaux ?? []} matieres={matieres ?? []} liens={liens ?? []} champs={["classe", "matiere"]}
            vides={["Toutes les classes", "Toutes les matières"]} niveauRequis={false} niveauInitial={classe ?? undefined} matiereInitiale={matiere}
            etiquette="text-sm" select="mt-1 w-full rounded border p-2" />
          <button className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white">Filtrer</button>
        </form>
        {!liste?.length ? (
          <p className="text-slate-600">Aucun quiz ni examen blanc pour l’instant.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {liste.map((q) => {
              const positions = rangs.get(q.level_id+":"+q.subject_id) ?? {};
              const lecon = q.lecon_no && positions[q.lecon_no] ? nomLeconClassee(positionsAfficheesPC(q.level_id, q.subject_id, positions, q.lecon_no), q.lecon_no, q.lecon)
                : q.lecon ? sansNumeroLecon(q.lecon) : null;
              const total = (q.quiz_questions as unknown as { count: number }[])[0]?.count ?? 0;
              return (
                <li key={q.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white p-4">
                  <div className="min-w-0">
                    <p className="font-medium">{q.title}</p>
                    {!q.duree_minutes && lecon ? <p className="break-words text-sm text-slate-700">{lecon}</p> : null}
                    <p className="text-sm text-slate-600">
                      {q.duree_minutes ? `${q.giga ? "Giga examen" : "Examen blanc"} de ${dureeLisible(q.duree_minutes)}` : "Quiz"} · {nom(q.levels)} · {nomMatierePC(nom(q.subjects), q.level_id, q.subject_id, positions, q.lecon_no)} · {q.offre === "premium" ? "Premium" : q.offre === "gratuit" ? "Gratuit" : "Standard"} · {q.giga ? "sujet à rédiger" : `${total} question${total > 1 ? "s" : ""}`} ·{" "}
                      {!q.published ? "Verrouillé" : q.duree_minutes ? ETATS[etatExamen(q.ouvre_le, q.ferme_le)] : q.chrono_secondes ? "Publié · accès selon le parcours" : "Déverrouillé"}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Link href={`/admin/quiz/${q.id}/lire`} className="rounded bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">
                      Lire
                    </Link>
                    {q.duree_minutes && q.published ? null : (
                      <Link href={`/admin/quiz?id=${q.id}`} className="rounded bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">
                        Modifier
                      </Link>
                    )}
                    {q.duree_minutes ? (
                      <Link href={`/admin/quiz/${q.id}`} className="rounded bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-700">
                        {q.published ? "Suivre" : "Déverrouiller"}
                      </Link>
                    ) : (
                      <form action={publierQuiz}>
                        <input type="hidden" name="id" value={q.id} />
                        <input type="hidden" name="publier" value={q.published ? "non" : "oui"} />
                        <button className="rounded bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-700">
                          {q.published ? "Verrouiller" : "Déverrouiller"}
                        </button>
                      </form>
                    )}
                    {!q.published && (
                      <form action={supprimerQuiz}>
                        <input type="hidden" name="id" value={q.id} />
                        <button className="rounded px-3 py-1 text-sm text-red-600 hover:bg-red-50">Supprimer</button>
                      </form>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
