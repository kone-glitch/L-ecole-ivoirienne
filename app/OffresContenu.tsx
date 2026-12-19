import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { etatAbonnement } from "@/lib/abonnement";
import { bibliothequeOuverte } from "@/lib/bibliotheque-publique";
import LiensLegaux from "./LiensLegaux";
import BandeauAbonnement from "./BandeauAbonnement";
import BandeauPaiement from "./BandeauPaiement";
import { commander } from "./parent/offres/actions";
import { accesDocuments, dureeForfait, libelleEconomieAnnuelle, lireIdForfait, messagesEstimesPourEchanges, accesGratuit } from "@/lib/abonnements-affichage";

const PERIODES: Record<string, string> = { jour: "1 jour", semaine: "1 semaine", mois: "1 mois", annee: "1 an" };
const NOMS: Record<string, string> = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };
const STATUTS: Record<string, string> = { success: "Réussi", pending: "En attente", failed: "Échoué" };
const prix = (n: number) => new Intl.NumberFormat("fr-FR").format(n) + " FCFA";
const date = (d: string) =>
  new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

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

function decrire(l: Limites, role: "parent" | "eleve", bibliotheque: boolean): string[] {
  const lignes = [
    l.school_tokens_per_day != null
      ? `${l.school_tokens_per_day.toLocaleString("fr-CI")} tokens par jour pour le tuteur scolaire`
      : `${l.ai_questions_per_day} échanges au tuteur par jour (jusqu’à ${messagesEstimesPourEchanges(l.ai_questions_per_day)} messages question + réponse)`,
  ];
  if (role === "parent") {
    lignes.push(`Jusqu’à ${l.max_children} enfant${l.max_children > 1 ? "s" : ""} lié${l.max_children > 1 ? "s" : ""} dans l’espace parent`);
  }
  lignes.push(l.tier === "gratuit" ? accesGratuit(bibliotheque) : accesDocuments(l.can_download, bibliotheque));
  if (!l.can_download) lignes.push("Pas de téléchargement");
  if (role === "parent") lignes.push("Espace parent pour suivre l’enfant");
  if (l.detailed_ai) lignes.push("Explications détaillées de l'IA");
  return lignes;
}

export default async function OffresContenu({
  userId,
  role,
  erreur,
  info,
  enfant,
  plan,
  quotaAtteint = false,
  embedded = false,
}: {
  userId: string;
  role: "parent" | "eleve";
  erreur?: string;
  info?: string;
  enfant?: string;
  plan?: string;
  quotaAtteint?: boolean;
  embedded?: boolean;
}) {
  const parent = role === "parent";
  const retour = parent ? "/parent/offres" : "/eleve/offres";
  const accueil = parent ? "/parent" : "/eleve";
  const planInitial = parent ? lireIdForfait(plan) : null;
  const supabase = await createClient();
  const { data: enfants } = parent
    ? await supabase
        .from("profiles")
        .select("id, full_name")
        .eq("parent_id", userId)
        .eq("role", "student")
        .order("full_name")
    : { data: null };
  const enfantChoisi = enfants?.find((e) => e.id === enfant) ?? (enfant || planInitial ? null : enfants?.[0]) ?? null;
  const beneficiaireId = parent ? enfantChoisi?.id : userId;
  const etat = await etatAbonnement(beneficiaireId ?? userId);
  const { data: limites } = await supabase.from("tier_limits").select("*");
  const bibliotheque = await bibliothequeOuverte();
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
        .neq("provider", "saspay_sandbox")
        .order("created_at", { ascending: false })
        .limit(10);
  const nomPlan = (id: number) => {
    const p = plans?.find((x) => x.id === id);
    return p ? `${NOMS[p.tier]} · ${PERIODES[p.period] ?? p.period}` : "Offre";
  };
  const forfaitInitial = planInitial ? plans?.find((p) => p.id === planInitial) : null;
  const Wrapper = embedded ? "section" : "main";
  const Heading = embedded ? "h2" : "h1";

  return (
    <Wrapper className={`${parent ? "parent-offers-page " : "student-offers-page "}mx-auto max-w-4xl px-6 py-10`}>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Heading className="text-2xl font-bold">
          {quotaAtteint ? "Choisir un abonnement" : parent ? "Offres et abonnement" : "Mon abonnement"}
        </Heading>
        {!embedded ? (
          <Link
            href={quotaAtteint && !parent ? "/eleve/historique" : accueil}
            className={parent ? "parent-button parent-button-secondary" : "text-sm text-slate-600 underline"}
          >
            {quotaAtteint && !parent ? "← Mes conversations" : parent ? "← Retour à l’espace parent" : "← Mon espace"}
          </Link>
        ) : null}
      </header>

      <BandeauAbonnement userId={beneficiaireId ?? userId} role={role} /><BandeauPaiement />
      {parent ? (
        <section className="mb-6 rounded-xl border bg-white p-4" aria-labelledby="parent-offer-child-title">
          <h2 id="parent-offer-child-title" className="mb-3 text-sm font-bold text-slate-700">Choisir l’enfant concerné</h2>
          {enfants?.length ? (
            <div className="flex flex-wrap gap-2">
              {enfants.map((e) => (
                <Link
                  key={e.id}
                  href={`${retour}?enfant=${encodeURIComponent(e.id)}${planInitial ? `&plan=${planInitial}` : ""}`}
                  aria-current={e.id === enfantChoisi?.id ? "page" : undefined}
                  className={`rounded-full border px-4 py-2 text-sm font-semibold ${e.id === enfantChoisi?.id ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-200 text-slate-700 hover:border-emerald-500"}`}
                >
                  {e.full_name}
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-600">
              Lie d’abord un compte élève à ton espace parent pour lui choisir une offre. {" "}
              <Link href={planInitial ? `/parent?plan=${planInitial}` : "/parent"} className="font-semibold text-emerald-700 underline">Gérer les enfants</Link>
            </p>
          )}
        </section>
      ) : null}
      {parent && planInitial ? (
        forfaitInitial ? enfantChoisi ? (
          <section className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-sm text-emerald-950">
              Forfait sélectionné : <strong>{nomPlan(forfaitInitial.id)}</strong> pour <strong>{enfantChoisi.full_name}</strong>.
            </p>
            <form action={commander}>
              <input type="hidden" name="plan_id" value={forfaitInitial.id} />
              <input type="hidden" name="student_id" value={enfantChoisi.id} />
              <input type="hidden" name="retour" value={retour} />
              <button className="parent-button parent-button-primary">Continuer avec ce forfait</button>
            </form>
          </section>
        ) : (
          <p className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            Forfait sélectionné : <strong>{nomPlan(planInitial)}</strong>. Choisis d’abord l’enfant qui le recevra.
          </p>
        ) : (
          <p role="alert" className="mb-6 rounded-xl bg-red-50 p-4 text-sm text-red-800">
            Ce forfait n’est plus disponible. Choisis une offre active ci-dessous.
          </p>
        )
      ) : null}
      {quotaAtteint ? (
        <div className="mb-6 rounded-xl border border-orange-300 bg-orange-50 p-4 text-orange-950" role="status">
          <p className="font-bold">Ton quota quotidien du tuteur est atteint.</p>
          <p className="mt-1 text-sm">Choisis une formule ci-dessous pour continuer, ou reviens quand ton quota sera renouvelé.</p>
        </div>
      ) : null}
      {erreur && <p className="mb-4 rounded bg-red-50 p-3 text-red-700">{erreur}</p>}
      {info && <p className="mb-4 rounded bg-emerald-50 p-3 text-emerald-700">{info}</p>}

      <div className="mb-8 rounded-lg border bg-white p-4">
        <p className="text-sm text-slate-600">
          {parent ? `Offre actuelle de ${enfantChoisi?.full_name ?? "l’enfant sélectionné"}` : "Ton offre actuelle"}
        </p>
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
                {l && decrire(l, role, bibliotheque).map((ligne) => {
                  const inclus = !ligne.startsWith("Pas de");
                  return (
                    <li key={ligne} className={inclus ? undefined : "text-slate-500"}>
                      <span aria-hidden="true" className={inclus ? "font-bold text-emerald-700" : "font-bold text-slate-400"}>{inclus ? "✓" : "✕"}</span>{" "}
                      {ligne}
                    </li>
                  );
                })}
              </ul>
              {tier === "gratuit" ? (
                <p className="text-sm text-slate-500">Toujours disponible.</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {lesPlans.map((p) => (
                    <form key={p.id} action={commander} className="grid gap-2 rounded border p-2 text-sm sm:flex sm:items-center sm:justify-between">
                      <input type="hidden" name="plan_id" value={p.id} />
                      <input type="hidden" name="retour" value={retour} />
                      {parent && beneficiaireId ? <input type="hidden" name="student_id" value={beneficiaireId} /> : null}
                      <span>
                        <strong className="text-base">{prix(p.price_xof)}</strong>{" "}
                        <span className="text-slate-600">
                          · {PERIODES[p.period] ?? p.period}
                          {(PERIODES[p.period] ?? p.period) === dureeForfait(p.duration_days) ? "" : ` (${dureeForfait(p.duration_days)})`}
                        </span>
                        {libelleEconomieAnnuelle(p, plans ?? []) ? <small className="block text-emerald-800">{libelleEconomieAnnuelle(p, plans ?? [])}</small> : null}
                      </span>
                      <button
                        type="submit"
                        disabled={parent && !beneficiaireId}
                        aria-label={`Continuer vers le paiement ${NOMS[tier]} ${PERIODES[p.period] ?? p.period}${parent && enfantChoisi ? ` pour ${enfantChoisi.full_name}` : ""}`}
                        className={"btn w-full justify-center sm:w-auto " + (tier === "standard" ? "btn-standard" : "btn-premium")}
                      >
                        Continuer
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
        Paiement unique, sans renouvellement automatique. Paiement sécurisé par Mobile Money : les moyens disponibles s’affichent à l’étape du paiement. Vérifie le montant avant de confirmer.
        {parent
          ? enfantChoisi
            ? ` Cette offre sera appliquée uniquement au compte de ${enfantChoisi.full_name}.`
            : " Choisis un enfant lié pour continuer."
          : " Une offre achetée par ton parent est attribuée à un enfant précis. Si une offre a été choisie pour toi, elle apparaît ici."}
      </p>

      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs font-semibold text-slate-600 underline"><LiensLegaux /></p>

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
    </Wrapper>
  );
}

