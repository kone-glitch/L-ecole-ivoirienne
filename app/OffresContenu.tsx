import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { etatAbonnement } from "@/lib/abonnement";
import BandeauAbonnement from "./BandeauAbonnement";
import BandeauPaiement from "./BandeauPaiement";
import { commander } from "./parent/offres/actions";

const PERIODES: Record<string, string> = { jour: "1 jour", semaine: "1 semaine", mois: "1 mois", annee: "1 an" };
const NOMS: Record<string, string> = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };
const STATUTS: Record<string, string> = { success: "Réussi", pending: "En attente", failed: "Échoué" };
const prix = (n: number) => new Intl.NumberFormat("fr-FR").format(n) + " FCFA";
const date = (d: string) =>
  new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

type Limites = {
  tier: string;
  ai_questions_per_day: number;
  quizzes_per_day: number | null;
  max_children: number;
  can_download: boolean;
  detailed_ai: boolean;
  full_dashboard: boolean;
};

function decrire(l: Limites, role: "parent" | "eleve"): string[] {
  const lignes = [
    `${l.ai_questions_per_day} question${l.ai_questions_per_day > 1 ? "s" : ""} au tuteur IA par jour`,
    l.quizzes_per_day == null ? "Quiz illimités" : `${l.quizzes_per_day} quiz par jour`,
  ];
  if (role === "parent") lignes.push(`${l.max_children} enfant${l.max_children > 1 ? "s" : ""} maximum`);
  lignes.push(
    l.can_download ? "Téléchargement des cours et des réponses du tuteur" : "Pas de téléchargement"
  );
  if (role === "parent")
    lignes.push(l.full_dashboard ? "Suivi complet pour le parent" : "Suivi simple pour le parent");
  if (l.detailed_ai) lignes.push("Explications détaillées de l'IA");
  return lignes;
}

export default async function OffresContenu({
  userId,
  role,
  erreur,
  info,
}: {
  userId: string;
  role: "parent" | "eleve";
  erreur?: string;
  info?: string;
}) {
  const parent = role === "parent";
  const retour = parent ? "/parent/offres" : "/eleve/offres";
  const accueil = parent ? "/parent" : "/eleve";
  const supabase = await createClient();

  const etat = await etatAbonnement(userId);
  const { data: limites } = await supabase.from("tier_limits").select("*");
  const parOffre = (limites ?? []) as Limites[];
  const { data: plans } = await supabase
    .from("plans")
    .select("id, tier, period, price_xof, duration_days")
    .eq("active", true)
    .order("duration_days");
  const { data: paiements } = parent
    ? { data: null }
    : await supabase
        .from("payments")
        .select("id, plan_id, amount_xof, status, created_at")
        .order("created_at", { ascending: false })
        .limit(10);
  const nomPlan = (id: number) => {
    const p = plans?.find((x) => x.id === id);
    return p ? `${NOMS[p.tier]} · ${PERIODES[p.period] ?? p.period}` : "Offre";
  };

  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">{parent ? "Offres et abonnement" : "Mon abonnement"}</h1>
        <Link href={accueil} className="text-sm text-slate-600 underline">← Mon espace</Link>
      </header>

      <BandeauAbonnement userId={userId} role={role} /><BandeauPaiement />
      {erreur && <p className="mb-4 rounded bg-red-50 p-3 text-red-700">{erreur}</p>}
      {info && <p className="mb-4 rounded bg-emerald-50 p-3 text-emerald-700">{info}</p>}

      <div className="mb-8 rounded-lg border bg-white p-4">
        <p className="text-sm text-slate-600">{parent ? "Votre offre actuelle" : "Ton offre actuelle"}</p>
        <p className="text-xl font-bold">{NOMS[etat.offre]}</p>
        {etat.etat === "gratuit" && (
          <p className="text-sm text-slate-600">Aucun abonnement payant en cours.</p>
        )}
        {etat.etat === "expire" && etat.fin && (
          <p className="text-sm text-red-700">Le dernier abonnement s'est terminé le {date(etat.fin)}.</p>
        )}
        {(etat.etat === "actif" || etat.etat === "bientot") && etat.fin && (
          <p className="text-sm text-slate-600">
            Valable jusqu'au {date(etat.fin)} ({etat.joursRestants} jour{(etat.joursRestants ?? 0) > 1 ? "s" : ""} restant{(etat.joursRestants ?? 0) > 1 ? "s" : ""}).
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {["gratuit", "standard", "premium"].map((tier) => {
          const l = parOffre.find((x) => x.tier === tier);
          const actuelle = etat.offre === tier;
          const lesPlans = (plans ?? []).filter((p) => p.tier === tier);
          return (
            <section key={tier} className={`rounded-lg border bg-white p-4 ${actuelle ? "border-emerald-500 ring-2 ring-emerald-500" : ""}`}>
              <h2 className="text-lg font-bold">{NOMS[tier]}</h2>
              {actuelle && <p className="mb-2 text-xs font-semibold text-emerald-700">Offre actuelle</p>}
              <ul className="mb-4 mt-2 space-y-1 text-sm text-slate-700">
                {l && decrire(l, role).map((ligne) => <li key={ligne}>✓ {ligne}</li>)}
              </ul>
              {tier === "gratuit" ? (
                <p className="text-sm text-slate-500">Toujours disponible.</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {lesPlans.map((p) => (
                    <form key={p.id} action={commander} className="flex items-center justify-between gap-2 rounded border p-2 text-sm">
                      <input type="hidden" name="plan_id" value={p.id} />
                      <input type="hidden" name="retour" value={retour} />
                      <span>{PERIODES[p.period] ?? p.period} : <strong>{prix(p.price_xof)}</strong></span>
                      <button className={"btn min-w-24 justify-center " + (tier === "standard" ? "btn-standard" : "btn-premium")}>
                        Payer
                      </button>
                    </form>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>

      <p className="mt-6 text-xs text-slate-500">
        Paiement par Wave, Orange Money, MTN ou Moov, avec ton numéro ou celui d'un proche.
        {parent
          ? " L'abonnement s'applique à tous vos enfants, dans la limite de l'offre."
          : " Si tu es lié à un parent, tu profites aussi de son abonnement : c'est la meilleure offre qui compte."}
      </p>

      {!parent && paiements && paiements.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-semibold">Mes paiements</h2>
          <ul className="flex flex-col gap-2">
            {paiements.map((p) => (
              <li key={p.id} className="flex items-center justify-between rounded-lg border bg-white p-3 text-sm">
                <div>
                  <p className="font-medium">{nomPlan(p.plan_id)}</p>
                  <p className="text-slate-600">{date(p.created_at)}</p>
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
        </section>
      )}
    </main>
  );
}

