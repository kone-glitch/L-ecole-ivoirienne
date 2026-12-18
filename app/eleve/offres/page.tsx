import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, ShieldCheck, Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { etatAbonnement } from "@/lib/abonnement";
import { bibliothequeOuverte } from "@/lib/bibliotheque-publique";
import { avantagesOffre, NOMS_OFFRES, NOMS_PERIODES, SANS_BIBLIOTHEQUE, type LimitesOffre } from "@/lib/abonnements-affichage";
import BandeauAbonnement from "../../BandeauAbonnement";
import BandeauPaiement from "../../BandeauPaiement";
import LiensLegaux from "../../LiensLegaux";
import ComparateurOffres from "./ComparateurOffres";
import { prixOffre, type CarteOffre, type Forfait } from "./catalogue";
import "./offres-eleve.css";

const FORMULES = ["gratuit", "standard", "premium"] as const;
const STATUTS: Record<string, string> = { success: "Réussi", pending: "En attente", failed: "Échoué" };
const date = (d: string) => new Intl.DateTimeFormat("fr-CI", { dateStyle: "long", timeZone: "Africa/Abidjan" }).format(new Date(d));

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; info?: string; quota?: string }>;
}) {
  const { erreur, info, quota } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (moi?.role !== "student") redirect("/parent/offres");

  const [etat, bibliotheque, limites, plans, paiements] = await Promise.all([
    etatAbonnement(user.id),
    bibliothequeOuverte(),
    supabase.from("tier_limits").select("*"),
    supabase.from("plans").select("id, tier, period, price_xof, duration_days").eq("active", true).order("duration_days"),
    supabase.from("payments").select("id, plan_id, amount_xof, status, created_at")
      .neq("provider", "saspay_sandbox").order("created_at", { ascending: false }).limit(10),
  ]);
  const forfaits = (plans.data ?? []) as Forfait[];
  const cartes: CarteOffre[] = FORMULES.map((id) => {
    const reglage = (limites.data as LimitesOffre[] | null)?.find((l) => l.tier === id);
    const avantages = avantagesOffre(reglage, bibliotheque).map((avantage) => avantage === SANS_BIBLIOTHEQUE
      ? "Aperçu des cours gratuits selon ta classe"
      : avantage);
    return { id, titre: NOMS_OFFRES[id], avantages };
  });

  return (
    <main className="lei-offres-page">
      <header className="lei-offres-entete">
        <div className="lei-offres-conteneur">
          <Link className="lei-offres-retour" href={quota === "atteint" ? "/eleve/historique" : "/eleve"}>
            <ArrowLeft size={19} aria-hidden="true" />
            {quota === "atteint" ? "Mes conversations" : "Mon espace"}
          </Link>
          <h1>Offres et tarifs</h1>
          <p>Choisis la formule qui te convient.</p>
        </div>
      </header>

      <div className="lei-offres-conteneur lei-offres-corps">
        <section aria-label="Ton offre actuelle" className="lei-offres-carte lei-offres-abonnement">
          <div className="lei-offres-abonnement-ligne">
            <Wallet size={23} aria-hidden="true" />
            <span>Ton offre actuelle</span>
            <strong className={`lei-offres-badge ${etat.offre === "premium" ? "lei-offres-badge-or" : ""}`}>{NOMS_OFFRES[etat.offre]}</strong>
          </div>
          {etat.fin && etat.etat !== "expire" ? <p>Valable jusqu’au {date(etat.fin)}.</p> : null}
          <Link className="lei-offres-lien" href="/eleve/special">
            Mes abonnements et matières renforcées <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </section>

        <div className="lei-offres-bandeaux">
          <BandeauAbonnement userId={user.id} role="eleve" />
          <BandeauPaiement />
          {quota === "atteint" ? <p role="status" className="lei-offres-alerte">Tu as atteint ta limite quotidienne. Tu peux attendre son renouvellement ou choisir une offre.</p> : null}
          {erreur ? <p role="alert" className="lei-offres-alerte lei-offres-erreur">{erreur}</p> : null}
          {info ? <p role="status" className="lei-offres-alerte lei-offres-info">{info}</p> : null}
          {plans.error ? <p role="alert" className="lei-offres-alerte lei-offres-erreur">Les forfaits sont momentanément indisponibles.</p> : null}
        </div>

        <ComparateurOffres offres={cartes} forfaits={forfaits} offreActuelle={etat.offre} />

        <aside className="lei-offres-carte lei-offres-confiance" aria-label="Informations de paiement">
          <ShieldCheck size={22} aria-hidden="true" />
          <div>
            <p><strong>Paiement unique, sans renouvellement automatique.</strong></p>
            <p>Les moyens disponibles et le montant final s’affichent avant confirmation.</p>
          </div>
        </aside>

        {paiements.data?.length ? (
          <section aria-labelledby="lei-offres-paiements" className="lei-offres-carte lei-offres-historique">
            <h2 id="lei-offres-paiements">Mes paiements</h2>
            <ul>
              {paiements.data.map((p) => {
                const forfait = forfaits.find((f) => f.id === p.plan_id);
                return <li key={p.id}>
                  <div><strong>{forfait ? `${NOMS_OFFRES[forfait.tier]} · ${NOMS_PERIODES[forfait.period] ?? forfait.period}` : "Offre"}</strong><p>{date(p.created_at)}</p></div>
                  <div className="lei-offres-paiement-montant"><strong>{prixOffre(p.amount_xof)}</strong><p data-statut={p.status}>{STATUTS[p.status] ?? p.status}</p></div>
                </li>;
              })}
            </ul>
          </section>
        ) : null}

        <footer className="lei-offres-legaux"><LiensLegaux /></footer>
      </div>
    </main>
  );
}
