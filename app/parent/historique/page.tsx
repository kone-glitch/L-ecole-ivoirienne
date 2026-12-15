import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { messagesEstimesPourEchanges } from "@/lib/abonnements-affichage";

const STATUTS: Record<string, string> = { success: "Réussi", pending: "En attente", failed: "Échoué" };
const NOMS: Record<string, string> = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };
const PERIODES: Record<string, string> = { jour: "1 jour", semaine: "1 semaine", mois: "1 mois", annee: "1 an" };
const FOURNISSEURS: Record<string, string> = {
  saspay: "Paiement en ligne",
  saspay_sandbox: "Paiement de test (aucun débit)",
  jeko: "Paiement en ligne",
};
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
    .select("id, plan_id, student_id, amount_xof, status, provider, created_at")
    .order("created_at", { ascending: false })
    .limit(50);

  const { data: enfants } = await supabase
    .from("profiles")
    .select("id, full_name")
    .eq("parent_id", user.id);
  const ids = (enfants ?? []).map((e) => e.id);
  const { data: abonnements } = await createAdminClient()
    .from("subscriptions")
    .select("id, parent_id, student_id, tier, starts_at, ends_at")
    .in("parent_id", [user.id, ...ids])
    .order("starts_at", { ascending: false })
    .limit(50);
  const nomEnfant = (id: string | null) => enfants?.find((enfant) => enfant.id === id)?.full_name;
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
    <main className="parent-history-page mx-auto max-w-3xl px-6 py-10">
      <header className="parent-page-heading">
        <h1 className="text-2xl font-bold">Historique</h1>
        <div className="parent-history-nav">
          <Link href="/parent/offres" className="parent-button parent-button-secondary">Offres</Link>
          <Link href="/parent" className="parent-button parent-button-secondary">← Retour à l’espace parent</Link>
        </div>
      </header>

      <section className="parent-history-section mb-10">
        <h2 className="mb-3 text-lg font-semibold">Paiements</h2>
        {paiements && paiements.length > 0 ? (
          <ul className="parent-record-list flex flex-col gap-2">
            {paiements.map((p) => (
              <li key={p.id} className="parent-record-row flex items-center justify-between rounded-lg border bg-white p-3 text-sm">
                <div>
                  <p className="font-medium">{nomPlan(p.plan_id)}</p>
                  <p className="text-slate-600">
                    {p.student_id ? `Pour ${nomEnfant(p.student_id) ?? "un enfant lié"} · ` : ""}{heure(p.created_at)} · {FOURNISSEURS[p.provider] ?? p.provider}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-semibold">{prix(p.amount_xof)}</p>
                  <p className={p.provider === "saspay_sandbox" ? "text-sky-800" : p.status === "success" ? "text-emerald-700" : p.status === "failed" ? "text-red-700" : "text-orange-700"}>
                    {p.provider === "saspay_sandbox" ? "Test (sans débit réel)" : STATUTS[p.status] ?? p.status}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate-600">Aucun paiement pour l'instant.</p>
        )}
      </section>

      <section className="parent-history-section mb-10">
        <h2 className="mb-3 text-lg font-semibold">Abonnements</h2>
        {abonnements && abonnements.length > 0 ? (
          <ul className="parent-record-list flex flex-col gap-2">
            {abonnements.map((a) => {
              const debut = new Date(a.starts_at).getTime();
              const fin = new Date(a.ends_at).getTime();
              const etat = fin <= maintenant ? "Terminé" : debut > maintenant ? "À venir" : "En cours";
              const beneficiaireId = a.student_id ?? (ids.includes(a.parent_id) ? a.parent_id : null);
              return (
                <li key={a.id} className="parent-record-row flex items-center justify-between rounded-lg border bg-white p-3 text-sm">
                  <div>
                    <p className="font-medium">
                      {NOMS[a.tier]}{beneficiaireId ? ` · ${nomEnfant(beneficiaireId) ?? "enfant lié"}` : " · offre familiale"}
                    </p>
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

      <section className="parent-history-section">
        <h2 className="mb-3 text-lg font-semibold">Activité des enfants</h2>
        {enfants && enfants.length > 0 ? (
          enfants.map((e) => {
            const echangesTotal = (usage ?? []).filter((u) => u.student_id === e.id).reduce((s, u) => s + u.ai_questions, 0);
            const echangesAujourdhui = (usage ?? []).find((u) => u.student_id === e.id && u.day === aujourdhui)?.ai_questions ?? 0;
            const convs = (conversations ?? []).filter((c) => c.student_id === e.id).slice(0, 8);
            return (
              <div key={e.id} className="parent-activity-card mb-4 rounded-lg border bg-white p-4">
                <p className="font-semibold">{e.full_name}</p>
                <p className="mb-2 text-sm text-slate-600">
                  Messages au tuteur (estimés) : {messagesEstimesPourEchanges(echangesAujourdhui)} aujourd'hui · {messagesEstimesPourEchanges(echangesTotal)} sur les 7 derniers jours
                </p>
                {convs.length > 0 ? (
                  <ul className="space-y-1 text-sm">
                    {convs.map((c) => (
                      <li key={c.id} className="parent-conversation-row flex justify-between gap-3">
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
