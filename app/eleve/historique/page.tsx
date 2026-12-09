import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import BoutonConfirme from "../../BoutonConfirme";
import { supprimerConversation, supprimerToutes } from "./actions";

const heure = (d: string) =>
  new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string }>;
}) {
  const { ok } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (moi?.role !== "student") redirect("/parent");

  const { data: conversations } = await supabase
    .from("conversations")
    .select("id, title, created_at")
    .eq("student_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  const { data: reglage } = await createAdminClient()
    .from("app_settings")
    .select("value")
    .eq("key", "conversation_retention_days")
    .maybeSingle();
  const jours = reglage?.value ?? 0;

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <header className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Mes conversations</h1>
        <Link href="/eleve" className="text-sm text-slate-600 underline">← Retour</Link>
      </header>

      {jours > 0 && (
        <p className="mb-4 text-sm text-slate-600">
          Tes conversations sont supprimées automatiquement après {jours} jours sans activité.
        </p>
      )}
      {ok && <p className="mb-4 rounded bg-emerald-50 p-3 text-emerald-700">{ok}</p>}

      {conversations && conversations.length > 0 ? (
        <>
          <ul className="mb-4 flex flex-col gap-2">
            {conversations.map((c) => (
              <li key={c.id} className="flex items-center gap-2">
                <Link href={`/eleve/tuteur?c=${c.id}`} className="block flex-1 rounded-lg border bg-white p-4 hover:bg-emerald-50">
                  <p className="font-medium">{c.title ?? "Conversation"}</p>
                  <p className="text-sm text-slate-600">{heure(c.created_at)}</p>
                </Link>
                <form action={supprimerConversation}>
                  <input type="hidden" name="id" value={c.id} />
                  <BoutonConfirme
                    message="Supprimer cette conversation ? Cette action est définitive."
                    className="rounded px-3 py-2 text-sm text-red-600 hover:bg-red-50"
                  >
                    Supprimer
                  </BoutonConfirme>
                </form>
              </li>
            ))}
          </ul>
          <form action={supprimerToutes}>
            <BoutonConfirme
              message="Supprimer TOUTES tes conversations ? Cette action est définitive."
              className="rounded border border-red-300 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
            >
              Tout supprimer
            </BoutonConfirme>
          </form>
        </>
      ) : (
        <p className="text-slate-600">
          Tu n'as aucune conversation. <Link href="/eleve/tuteur" className="text-emerald-700 underline">Poser une question</Link>
        </p>
      )}
    </main>
  );
}
