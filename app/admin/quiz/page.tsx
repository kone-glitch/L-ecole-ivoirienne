import Link from "next/link";
import { requireAdminPermission } from "@/lib/admin-access";
import { ecrireQuiz } from "@/lib/quiz";
import { createAdminClient } from "@/lib/supabase/admin";
import { publierQuiz, supprimerQuiz } from "./actions";
import FormulaireQuiz from "./FormulaireQuiz";

const nom = (lien: unknown) => ([lien].flat()[0] as { name?: string } | undefined)?.name ?? "";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; ok?: string; id?: string }>;
}) {
  const { erreur, ok, id } = await searchParams;
  await requireAdminPermission("content:manage");
  const admin = createAdminClient();
  const [{ data: niveaux }, { data: matieres }, { data: liste, error }] = await Promise.all([
    admin.from("levels").select("id, name").order("id"),
    admin.from("subjects").select("id, name").order("name"),
    admin
      .from("quiz")
      .select("id, title, level_id, subject_id, published, levels(name), subjects(name), quiz_questions(count)")
      .order("created_at", { ascending: false })
      .limit(300),
  ]);

  const choisi = liste?.find((q) => q.id === id);
  const { data: questions } = choisi
    ? await admin
        .from("quiz_questions")
        .select("question, choices, correct_index, explanation, notion")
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
    })),
  );

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <header className="mb-6">
        <h1 className="font-display text-3xl font-bold leading-tight">Quiz</h1>
        <p className="mt-1 text-slate-600">Réservés aux élèves Standard et Premium de la classe choisie.</p>
      </header>
      {erreur && <p role="alert" className="mb-4 rounded bg-red-50 p-3 text-red-700">{erreur}</p>}
      {ok && <p role="status" className="mb-4 rounded bg-emerald-50 p-3 text-emerald-700">{ok}</p>}
      {error && <p role="alert" className="mb-4 rounded bg-red-50 p-3 text-red-700">Les quiz n’ont pas pu être chargés.</p>}

      <section className="mb-10">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{choisi ? "Modifier le quiz" : "Nouveau quiz"}</h2>
          {choisi && <Link href="/admin/quiz" className="text-sm text-emerald-700 underline">Créer un nouveau quiz</Link>}
        </div>
        <FormulaireQuiz
          key={choisi?.id ?? `nouveau-${liste?.length ?? 0}`}
          niveaux={niveaux ?? []}
          matieres={matieres ?? []}
          quiz={
            choisi
              ? { id: choisi.id, title: choisi.title, level_id: choisi.level_id, subject_id: choisi.subject_id, texte }
              : undefined
          }
        />
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Quiz enregistrés ({liste?.length ?? 0})</h2>
        {!liste?.length ? (
          <p className="text-slate-600">Aucun quiz pour l’instant.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {liste.map((q) => {
              const total = (q.quiz_questions as unknown as { count: number }[])[0]?.count ?? 0;
              return (
                <li key={q.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white p-4">
                  <div className="min-w-0">
                    <p className="font-medium">{q.title}</p>
                    <p className="text-sm text-slate-600">
                      {nom(q.levels)} · {nom(q.subjects)} · {total} question{total > 1 ? "s" : ""} ·{" "}
                      {q.published ? "En ligne" : "Brouillon"}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Link href={`/admin/quiz?id=${q.id}`} className="rounded bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">
                      Modifier
                    </Link>
                    <form action={publierQuiz}>
                      <input type="hidden" name="id" value={q.id} />
                      <input type="hidden" name="publier" value={q.published ? "non" : "oui"} />
                      <button className="rounded bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-700">
                        {q.published ? "Retirer du site" : "Publier"}
                      </button>
                    </form>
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
