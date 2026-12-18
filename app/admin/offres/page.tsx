import { tauxDuJour } from "@/lib/taux-dollar";
import NoteTaux from "@/app/admin/NoteTaux";
import ChampMontant from "@/app/admin/ChampMontant";
import Link from "next/link";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { enregistrerTokensTuteur, enregistrerLimites, enregistrerPrix, enregistrerPrixParcours, enregistrerPlafond } from "./actions";
import QuotaMessagesField from "./QuotaMessagesField";

const NOMS: Record<string, string> = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };
const PERIODES: Record<string, string> = { jour: "1 jour", semaine: "1 semaine", mois: "1 mois", annee: "1 an" };

type Limites = {
  tier: string;
  ai_questions_per_day: number;
  school_tokens_per_day?: number | null;
  quizzes_per_day: number | null;
  max_children: number;
  can_download: boolean;
  detailed_ai: boolean;
  full_dashboard: boolean;
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; ok?: string }>;
}) {
  const { erreur, ok } = await searchParams;
  await requirePrincipalAdmin();
  const taux = await tauxDuJour();

  const admin = createAdminClient();
  const { data: limites } = await admin.from("tier_limits").select("*");
  const parOffre = (limites ?? []) as Limites[];
  const { data: plans } = await admin
    .from("plans")
    .select("id, tier, period, price_xof, duration_days, active")
    .order("tier")
    .order("duration_days");
  const { data: parcours } = await admin
    .from("plans_parcours")
    .select("id, parcours, tier, period, price_xof")
    .order("tier")
    .order("duration_days");
  const { data: reglage } = await admin
    .from("app_settings")
    .select("value")
    .eq("key", "free_ai_global_daily_cap")
    .maybeSingle();

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <header className="mb-6"><h1 className="font-display text-3xl font-bold leading-tight">Offres et prix</h1></header>

      {erreur && <p className="mb-4 rounded bg-red-50 p-3 text-red-700">{erreur}</p>}
      {ok && <p className="mb-4 rounded bg-emerald-50 p-3 text-emerald-700">{ok}</p>}

      <p className="mb-6 rounded-lg border bg-white p-4 text-sm text-slate-700">
        Les pages publiques affichent uniquement les forfaits actifs configurés ici. Un changement de prix ne modifie ni les abonnements déjà payés ni les paiements en cours.
      </p>

      <section className="mb-10 rounded-lg border bg-white p-4">
        <h2 className="mb-2 text-lg font-semibold">Portefeuille Tokens du tuteur scolaire</h2>
        <p className="mb-2 text-sm text-slate-700">Les salutations sont décomptées sur les portefeuilles actifs avec une estimation pour le message et la réponse. Elles ne passent pas par un modèle payant.</p>
        <p className="mb-3 text-sm text-slate-700">Le crédit est individuel et renouvelé à minuit, heure d’Abidjan, sans report. Laisse un champ vide pour conserver le quota de questions de cette offre. Ce réglage ne change pas les budgets, les paiements ni les concours.</p>
        {parOffre.filter((l) => "school_tokens_per_day" in l).map((l) => (
          <form key={l.tier} action={enregistrerTokensTuteur} className="mb-3 flex flex-wrap items-end gap-2">
            <input type="hidden" name="tier" value={l.tier} />
            <label className="text-sm">{NOMS[l.tier]} : tokens par élève et par jour
              <input name="school_tokens_per_day" type="number" min={1} max={100000000} defaultValue={l.school_tokens_per_day ?? ""} className="mt-1 block rounded border p-2" />
            </label>
            <button className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white">Enregistrer</button>
          </form>
        ))}
        {!parOffre.some((l) => "school_tokens_per_day" in l) ? <p className="text-sm">La mise à jour de la base n’est pas encore installée.</p> : null}
      </section>
      <h2 className="mb-3 text-lg font-semibold">Limites par offre</h2>
      <div className="mb-10 flex flex-col gap-4">
        {["gratuit", "standard", "premium"].map((tier) => {
          const l = parOffre.find((x) => x.tier === tier);
          if (!l) return null;
          return (
            <form key={tier} action={enregistrerLimites} className="rounded-lg border bg-white p-4">
              <input type="hidden" name="tier" value={tier} />
              <h3 className="mb-3 font-bold">{NOMS[tier]}</h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <QuotaMessagesField
                  quotaInitial={l.ai_questions_per_day}
                  name="ai_messages_per_day"
                  maxEchanges={10000}
                />
                <label className="text-sm">
                  Quiz par jour (vide = illimité)
                  <input name="quizzes_per_day" type="number" min={0} max={1000} defaultValue={l.quizzes_per_day ?? ""} className="mt-1 w-full rounded border p-2" />
                </label>
                <label className="text-sm">
                  Enfants maximum
                  <input name="max_children" type="number" min={1} max={20} required defaultValue={l.max_children} className="mt-1 w-full rounded border p-2" />
                </label>
              </div>
              <div className="mt-3 flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="can_download" defaultChecked={l.can_download} /> Téléchargement
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="detailed_ai" defaultChecked={l.detailed_ai} /> IA détaillée
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="full_dashboard" defaultChecked={l.full_dashboard} /> Suivi complet du parent
                </label>
              </div>
              <button className="mt-4 rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">
                Enregistrer {NOMS[tier]}
              </button>
            </form>
          );
        })}
      </div>

      <h2 className="mb-3 text-lg font-semibold">Prix des forfaits</h2>
      <div className="mb-3"><NoteTaux taux={taux} /></div>
      <ul className="mb-10 flex flex-col gap-2">
        {(plans ?? []).map((p) => (
          <li key={p.id}>
            <form action={enregistrerPrix} className="flex flex-wrap items-center gap-3 rounded-lg border bg-white p-3 text-sm">
              <input type="hidden" name="plan_id" value={p.id} />
              <span className="w-40 font-medium">
                {NOMS[p.tier]} · {PERIODES[p.period] ?? p.period}
              </span>
              <ChampMontant key={p.price_xof} name="price_xof" xof={p.price_xof} taux={taux?.fcfa ?? null} libelle={`Prix ${NOMS[p.tier]}, ${PERIODES[p.period] ?? p.period}`} min={200} pas={5} requis className="w-24 rounded border p-2" />
              <label className="flex items-center gap-2">
                <input type="checkbox" name="active" defaultChecked={p.active} /> En vente
              </label>
              <button className="ml-auto rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-700">
                Enregistrer
              </button>
            </form>
          </li>
        ))}
      </ul>

      {parcours && parcours.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-3 text-lg font-semibold">Prix préparés : concours et offre combinée</h2>
          <p className="mb-4 rounded-lg border bg-white p-4 text-sm text-slate-700">
            Ces offres ne sont pas encore en vente et ne s’affichent pas sur le site. Tu peux déjà ajuster leurs prix.
          </p>
          {[["concours", "Préparation à un concours"], ["combine", "Scolarité et concours"]].map(([code, titre]) => (
            <div key={code} className="mb-6">
              <h3 className="mb-2 font-bold">{titre}</h3>
              <ul className="flex flex-col gap-2">
                {parcours.filter((p) => p.parcours === code).map((p) => (
                  <li key={p.id}>
                    <form action={enregistrerPrixParcours} className="flex flex-wrap items-center gap-3 rounded-lg border bg-white p-3 text-sm">
                      <input type="hidden" name="id" value={p.id} />
                      <span className="w-40 font-medium">{NOMS[p.tier]} · {PERIODES[p.period] ?? p.period}</span>
                      <ChampMontant key={p.price_xof} name="price_xof" xof={p.price_xof} taux={taux?.fcfa ?? null} libelle={`Prix ${titre}, ${NOMS[p.tier]}, ${PERIODES[p.period] ?? p.period}`} min={200} pas={5} requis className="w-24 rounded border p-2" />
                      <button className="ml-auto rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-700">
                        Enregistrer
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      <h2 className="mb-3 text-lg font-semibold">Plafond global de l'IA gratuite</h2>
      <form action={enregistrerPlafond} className="rounded-lg border bg-white p-4 text-sm">
        <p className="mb-3 text-slate-600">
          Ce champ règle le nombre total de messages gratuits du tuteur par jour pour toute la plateforme. Le serveur
          compte 2 messages par échange complet : une question et une réponse. Par exemple, 600 messages correspondent
          à 300 échanges. Quand le plafond est atteint, les comptes gratuits voient « le tuteur est très sollicité »
          jusqu'au lendemain. Mettre 0 bloque l'IA pour tous les comptes gratuits.
        </p>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <QuotaMessagesField quotaInitial={Number(reglage?.value ?? 300)} name="messages_total" maxEchanges={1000000} />
          <button className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">
            Enregistrer
          </button>
        </div>
      </form>
    </main>
  );
}
