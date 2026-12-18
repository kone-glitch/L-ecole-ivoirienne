import Link from "next/link";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { estUuidSignalement, MOTIFS_SIGNALEMENT } from "@/lib/signalements-tuteur";
import { examinerSignalement } from "./actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ voir?: string; etat?: string }> }) {
  await requirePrincipalAdmin();
  const { voir, etat } = await searchParams;
  const db = createAdminClient();
  const [file, fiche] = await Promise.all([
    db.from("tutor_answer_reports").select("id, reason, created_at").is("reviewed_at", null)
      .order("created_at").limit(50),
    voir && estUuidSignalement(voir)
      ? db.from("tutor_answer_reports").select("id, reason, message_id, reviewed_at").eq("id", voir).maybeSingle()
      : null,
  ]);
  // Seul le message choisi est consulté, jamais la question ni le reste du chat.
  const reponse = fiche?.data ? await db.from("messages").select("content")
    .eq("id", fiche.data.message_id).eq("role", "assistant").maybeSingle() : null;
  const motif = (code: string) => MOTIFS_SIGNALEMENT[code as keyof typeof MOTIFS_SIGNALEMENT] ?? "Autre problème";

  return (
    <main className="mx-auto max-w-4xl space-y-5 p-4 md:p-8">
      <header>
        <h1 className="font-display text-3xl font-bold">Signalements du tuteur</h1>
        <p className="mt-2 text-sm text-slate-700">Relis la réponse signalée avant de la marquer comme traitée.</p>
      </header>
      {etat === "traite" ? <p role="status">Signalement marqué comme traité.</p> : null}
      {etat === "erreur" || file.error || fiche?.error ? <p role="alert">Impossible de charger ou modifier le signalement.</p> : null}
      {fiche?.data ? (
        <section className="rounded-lg border border-slate-200 bg-white p-4" aria-label="Réponse signalée">
          <h2 className="font-semibold">{motif(fiche.data.reason)}</h2>
          {reponse?.data ? (
            <>
              <p className="my-3 whitespace-pre-wrap break-words rounded bg-slate-50 p-3 text-sm">{reponse.data.content}</p>
              {!fiche.data.reviewed_at ? (
                <form action={examinerSignalement}>
                  <input type="hidden" name="id" value={fiche.data.id} />
                  <button className="rounded bg-emerald-800 px-4 py-2 text-white">Marquer comme traité</button>
                </form>
              ) : <p>Déjà traité.</p>}
            </>
          ) : <p role="status">La réponse n’est pas disponible.</p>}
        </section>
      ) : null}
      <section aria-label="Signalements à traiter" className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="font-semibold">À traiter</h2>
        {file.data?.length ? (
          <ul className="divide-y">
            {file.data.map((r) => (
              <li key={r.id} className="py-3">
                <Link className="text-emerald-900 underline" href={"/admin/signalements?voir=" + r.id}>
                  {motif(r.reason)} · {new Date(r.created_at).toLocaleString("fr-CI", { timeZone: "Africa/Abidjan" })}
                </Link>
              </li>
            ))}
          </ul>
        ) : !file.error ? <p className="mt-2">Aucun signalement en attente.</p> : null}
      </section>
    </main>
  );
}
