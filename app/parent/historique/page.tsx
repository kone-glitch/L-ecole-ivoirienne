import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

const STATUTS: Record<string, string> = { success: "Réussi", pending: "En attente", failed: "Échoué" };
const NOMS: Record<string, string> = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };
const PERIODES: Record<string, string> = { jour: "1 jour", semaine: "1 semaine", mois: "1 mois", annee: "1 an" };
const prix = (n: number) => new Intl.NumberFormat("fr-FR").format(n) + " FCFA";
const date = (d: string) =>
  new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const heure = (d: string) =>
  new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default async function Page() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (moi?.role === "student") redirect("/eleve");

  const aujourdhui = new Date().toISOString().slice(0, 10);
  const ilYa7Jours = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);

  const { data: plans } = await supabase.from("plans").select("id, tier, period");
  const nomPlan = (id: number) => {
    const p = plans?.find((x) => x.id === id);
    return p ? `${NOMS[p.tier]} · ${PERIODES[p.period] ?? p.period}` : "Offre";
  };

  const { data: paiements } = await supabase
    .from("payments")
    .select("id, plan_id, amount_xof, status, provider, created_at")
    .order("created_at", { ascending: false })
    .limit(50);
  const { data: abonnements } = await supabase
    .from("subscriptions")
    .select("id, tier, starts_at, ends_at")
    .order("starts_at", { ascending: false })
    .limit(30);

  const { data: enfants } = await supabase
    .from("profiles")
    .select("id, full_name")
    .eq("parent_id", user.id);
  const ids = (enfants ?? []).map((e) => e.id);
  const { data: conversations } = ids.length
    ? await supabase
        .from("conversations")
        .select("id, student_id, title, created_at")
        .in("student_id", ids)
        .order("created_at", { ascending: false })
        .limit(60)
    : { data: [] };
  const { data: usage } = ids.length
    ? await supabase
        .from("usage_daily")
        .select("student_id, day, ai_questions")
        .in("student_id", ids)
        .gte("day", ilYa7Jours)
    : { data: [] };
  const maintenant = Date.now();

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <header className="mb-8 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Historique</h1>
        <div className="flex gap-4 text-sm">
          <Link href="/parent/offres" className="font-semibold text-emerald-700 underline">Offres</Link>
          <Link href="/parent" className="text-slate-600 underline">← Mon espace</Link>
        </div>
      </header>

      <section className="mb-10">
        <h2 className="mb-3 text-lg font-semibold">Paiements</h2>
        {paiements && paiements.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {paiements.map((p) => (
              <li key={p.id} className="flex items-center justify-between rounded-lg border bg-white p-3 text-sm">
                <div>
                  <p className="font-medium">{nomPlan(p.plan_id)}</p>
                  <p className="text-slate-600">{heure(p.created_at)} · {p.provider}</p>
                </div>
                <div className="text-right">
                  <p className="font-semibold">{prix(p.amount_xof)}</p>
                  <p className={p.status === "success" ? "text-emerald-700" : p.status === "failed" ? "text-red-700" : "text-orange-700"}>
                    {STATUTS[p.status] ?? p.status}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate-600">Aucun paiement pour l'instant.</p>
        )}
      </section>

      <section className="mb-10">
        <h2 className="mb-3 text-lg font-semibold">Abonnements</h2>
        {abonnements && abonnements.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {abonnements.map((a) => {
              const debut = new Date(a.starts_at).getTime();
              const fin = new Date(a.ends_at).getTime();
              const etat = fin <= maintenant ? "Terminé" : debut > maintenant ? "À venir" : "En cours";
              return (
                <li key={a.id} className="flex items-center justify-between rounded-lg border bg-white p-3 text-sm">
                  <div>
                    <p className="font-medium">{NOMS[a.tier]}</p>
                    <p className="text-slate-600">Du {date(a.starts_at)} au {date(a.ends_at)}</p>
                  </div>
                  <p className={etat === "En cours" ? "font-semibold text-emerald-700" : "text-slate-500"}>{etat}</p>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-slate-600">Aucun abonnement payant pour l'instant.</p>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Activité des enfants</h2>
        {enfants && enfants.length > 0 ? (
          enfants.map((e) => {
            const total = (usage ?? []).filter((u) => u.student_id === e.id).reduce((s, u) => s + u.ai_questions, 0);
            const auj = (usage ?? []).find((u) => u.student_id === e.id && u.day === aujourdhui)?.ai_questions ?? 0;
            const convs = (conversations ?? []).filter((c) => c.student_id === e.id).slice(0, 8);
            return (
              <div key={e.id} className="mb-4 rounded-lg border bg-white p-4">
                <p className="font-semibold">{e.full_name}</p>
                <p className="mb-2 text-sm text-slate-600">
                  Questions au tuteur : {auj} aujourd'hui · {total} sur les 7 derniers jours
                </p>
                {convs.length > 0 ? (
                  <ul className="space-y-1 text-sm">
                    {convs.map((c) => (
                      <li key={c.id} className="flex justify-between gap-3">
                        <span className="truncate">{c.title ?? "Conversation"}</span>
                        <span className="shrink-0 text-slate-500">{heure(c.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-500">Aucune conversation pour l'instant.</p>
                )}
              </div>
            );
          })
        ) : (
          <p className="text-slate-600">Aucun enfant ajouté.</p>
        )}
      </section>
    </main>
  );
}
