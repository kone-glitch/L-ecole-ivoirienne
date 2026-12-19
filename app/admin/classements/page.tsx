import Link from "next/link";
import { requireAdminPermission } from "@/lib/admin-access";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { classer } from "@/lib/classement";
import { elevesInscrits, notesClasse, reglagesClassement } from "@/lib/classe-examens";
import { dateLisible } from "@/lib/examens";
import { createAdminClient } from "@/lib/supabase/admin";
import { matieresDuClassement } from "@/lib/matieres-classe";
import ListeClasse from "./ListeClasse";
import Reglages from "./Reglages";
import TableauClassement from "./TableauClassement";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ classe?: string; ok?: string; erreur?: string }> }) {
  const [{ classe, ok, erreur }, acces] = await Promise.all([searchParams, requireAdminPermission("users:read")]);
  const { data: niveaux } = await createAdminClient().from("levels").select("id, name").order("id");
  const choisie = niveaux?.find((n) => String(n.id) === classe) ?? null;
  const [reglages, eleves, notes] = await Promise.all([
    reglagesClassement(),
    elevesInscrits(choisie?.id ?? null),
    notesClasse(choisie?.id ?? null, null, Boolean(choisie)),
  ]);
  const onglet = (actif: boolean) => `rounded-full border px-4 py-2 text-sm font-semibold ${actif ? "bg-emerald-600 text-white" : "bg-white"}`;
  const coefs = reglages ? { quiz: reglages.coef_quiz, examen: reglages.coef_examen } : undefined;
  const general = eleves && notes ? classer(eleves, notes, coefs) : null;
  const matieres = choisie && notes ? await matieresDuClassement(choisie.id, notes.map((n) => n.matiere)) : [];

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <header className="mb-6">
        <h1 className="font-display text-3xl font-bold leading-tight">Notes et classements</h1>
        <p className="mt-1 text-slate-600">
          Chaque élève inscrit entre tout seul dans la liste de sa classe, avec ses notes de quiz et d’examens.
        </p>
      </header>
      {erreur ? <p role="alert" className="mb-4 rounded bg-red-50 p-3 text-red-700">{erreur}</p> : null}
      {ok ? <p role="status" className="mb-4 rounded bg-emerald-50 p-3 text-emerald-800">{ok}</p> : null}
      <nav className="mb-6 flex flex-wrap gap-2" aria-label="Choisir une classe">
        <Link href="/admin/classements" aria-current={choisie ? undefined : "page"} className={onglet(!choisie)}>
          Plateforme et réglages
        </Link>
        {niveaux?.map((n) => (
          <Link
            key={n.id}
            href={`/admin/classements?classe=${n.id}`}
            aria-current={n.id === choisie?.id ? "page" : undefined}
            className={onglet(n.id === choisie?.id)}
          >
            {n.name}
          </Link>
        ))}
      </nav>
      {!eleves || !notes || !reglages || !general || !coefs ? (
        <p role="alert" className="rounded bg-red-50 p-3 text-red-700">La liste n’a pas pu être chargée. Rechargez la page.</p>
      ) : (
        <>
          {choisie ? (
            <ListeClasse classe={choisie} eleves={eleves} notes={notes} general={general} matieres={matieres} coefs={coefs} modifiable={acces.isPrincipal || hasAdminPermission(acces.permissions, "content:manage")} />
          ) : acces.isPrincipal || hasAdminPermission(acces.permissions, "users:manage") ? (
            <Reglages reglages={reglages} general={general} />
          ) : null}
          <section className="mb-10">
            <h2 className="mb-2 text-lg font-semibold">Classement général, {choisie?.name ?? "toute la plateforme"}</h2>
            <p className="mb-3 text-sm text-slate-600">
              Notes depuis le {dateLisible(reglages.periode_debut)}. Coefficients : quiz {coefs.quiz}, examens {coefs.examen}. Seul le premier
              essai d’un quiz compte. Chaque matière compte autant ; une épreuve non faite n’est pas comptée zéro.
            </p>
            <TableauClassement classement={general} epreuves classes={!choisie} />
          </section>
          {matieres.filter((m) => notes.some((n) => n.matiere === m.name)).map((m) => (
            <section key={m.id} className="mb-10">
              <h2 className="mb-2 text-lg font-semibold">{m.name}</h2>
              <TableauClassement classement={classer(eleves, notes.filter((n) => n.matiere === m.name), coefs)} epreuves />
            </section>
          ))}
        </>
      )}
    </main>
  );
}
