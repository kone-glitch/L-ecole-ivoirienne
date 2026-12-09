import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { enregistrerLimites, enregistrerPrix, enregistrerPlafond } from "./actions";

const NOMS: Record<string, string> = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };
const PERIODES: Record<string, string> = { jour: "1 jour", semaine: "1 semaine", mois: "1 mois", annee: "1 an" };

type Limites = {
  tier: string;
  ai_questions_per_day: number;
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
  const session = await createClient();
  const {
    data: { user },
  } = await session.auth.getUser();
  if (!user) redirect("/connexion");
  const { data: moi } = await session.from("profiles").select("role").eq("id", user.id).single();
  if (moi?.role !== "admin") redirect("/parent");

  const admin = createAdminClient();
  const { data: limites } = await admin.from("tier_limits").select("*");
  const parOffre = (limites ?? []) as Limites[];
  const { data: plans } = await admin
    .from("plans")
    .select("id, tier, period, price_xof, duration_days, active")
    .order("tier")
    .order("duration_days");
  const { data: reglage } = await admin
    .from("app_settings")
    .select("value")
    .eq("key", "free_ai_global_daily_cap")
    .maybeSingle();

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Offres et prix</h1>
        <Link href="/admin" className="text-sm text-slate-600 underline">Retour à l'administration</Link>
      </header>

      {erreur && <p className="mb-4 rounded bg-red-50 p-3 text-red-700">{erreur}</p>}
      {ok && <p className="mb-4 rounded bg-emerald-50 p-3 text-emerald-700">{ok}</p>}

      <p className="mb-6 rounded-lg border bg-white p-4 text-sm text-slate-700">
        Un changement de prix ne modifie ni les abonnements déjà payés ni les paiements en cours.
        La page d'accueil contient des chiffres écrits à la main : adapte-la si tu changes les limites.
      </p>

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
                <label className="text-sm">
                  Questions IA par jour
                  <input name="ai_questions_per_day" type="number" min={0} max={10000} required defaultValue={l.ai_questions_per_day} className="mt-1 w-full rounded border p-2" />
                </label>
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
      <ul className="mb-10 flex flex-col gap-2">
        {(plans ?? []).map((p) => (
          <li key={p.id}>
            <form action={enregistrerPrix} className="flex flex-wrap items-center gap-3 rounded-lg border bg-white p-3 text-sm">
              <input type="hidden" name="plan_id" value={p.id} />
              <span className="w-40 font-medium">
                {NOMS[p.tier]} · {PERIODES[p.period] ?? p.period}
              </span>
              <input name="price_xof" type="number" min={100} step={100} required defaultValue={p.price_xof} className="w-32 rounded border p-2" />
              <span className="text-slate-500">FCFA</span>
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

      <h2 className="mb-3 text-lg font-semibold">Plafond global de l'IA gratuite</h2>
      <form action={enregistrerPlafond} className="rounded-lg border bg-white p-4 text-sm">
        <p className="mb-3 text-slate-600">
          Nombre total de questions gratuites par jour pour toute la plateforme. Quand il est atteint,
          les comptes gratuits voient « le tuteur est très sollicité » jusqu'au lendemain. Mettre 0 bloque
          l'IA pour tous les comptes gratuits.
        </p>
        <div className="flex gap-2">
          <input name="valeur" type="number" min={0} max={1000000} required defaultValue={reglage?.value ?? 300} className="w-32 rounded border p-2" />
          <button className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">
            Enregistrer
          </button>
        </div>
      </form>
    </main>
  );
}
