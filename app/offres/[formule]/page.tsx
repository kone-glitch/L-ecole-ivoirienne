import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  avantagesOffre,
  dureeForfait,
  libelleEconomieAnnuelle,
  NOMS_OFFRES,
  NOMS_PERIODES,
  type LimitesOffre,
} from "@/lib/abonnements-affichage";
import { bibliothequeOuverte } from "@/lib/bibliotheque-publique";
import LiensLegaux from "../../LiensLegaux";
import "../offres.css";

type Plan = {
  id: number;
  tier: string;
  period: string;
  price_xof: number;
  duration_days: number;
};

const prix = (montant: number) =>
  new Intl.NumberFormat("fr-FR").format(montant) + " FCFA";

export default async function Page({
  params,
}: {
  params: Promise<{ formule: string }>;
}) {
  const { formule } = await params;
  if (formule !== "standard" && formule !== "premium") notFound();

  const supabase = await createClient();
  const [{ data: userData }, { data: limites }, { data: forfaits }] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("tier_limits")
      .select("*")
      .eq("tier", formule)
      .maybeSingle(),
    supabase
      .from("plans")
      .select("id, tier, period, price_xof, duration_days")
      .eq("tier", formule)
      .eq("active", true)
      .order("duration_days", { ascending: true }),
  ]);

  const plans = (forfaits ?? []) as Plan[];
  const limite = limites as LimitesOffre | null;
  const bibliotheque = await bibliothequeOuverte();
  const avantages = avantagesOffre(limite, bibliotheque);

  let retour = "/parent/offres";
  let compteParent = false;
  if (userData.user) {
    const { data: profil } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userData.user.id)
      .maybeSingle();
    if (profil?.role === "student") retour = "/eleve/offres";
    else compteParent = profil?.role === "parent";
  }

  return (
    <main className="offer-page">
      <div className="offer-page-shell">
        <nav className="offer-breadcrumb" aria-label="Fil d’Ariane">
          <Link href="/">Accueil</Link>
          <span aria-hidden="true">/</span>
          <span>{NOMS_OFFRES[formule]}</span>
        </nav>

        <header className={`offer-page-header offer-page-header-${formule}`}>
          <p className="offer-eyebrow">FORMULE {formule.toUpperCase()}</p>
          <h1>Tarifs {NOMS_OFFRES[formule]}</h1>
          <p>
            Choisis la durée qui te convient. Tu paies une seule fois : il n’y a pas de renouvellement automatique.
          </p>
        </header>

        <section className="offer-benefits" aria-labelledby="offer-benefits-title">
          <h2 id="offer-benefits-title">Avantages de l’offre {NOMS_OFFRES[formule]}</h2>
          {avantages.length > 0 ? (
            <ul>
              {avantages.map((avantage) => <li key={avantage}>{avantage}</li>)}
            </ul>
          ) : (
            <p>Les avantages de cette formule ne sont pas renseignés pour le moment.</p>
          )}
          {bibliotheque ? null : <p>La bibliothèque de cours et d’annales est en préparation. Elle n’est pas encore disponible : ton achat donne accès au tuteur et à l’espace parent.</p>}
        </section>

        <section className="offer-periods" aria-labelledby="offer-periods-title">
          <div className="offer-section-title">
            <div>
              <p className="offer-eyebrow">PÉRIODES DISPONIBLES</p>
              <h2 id="offer-periods-title">Choisis le forfait qui te convient</h2>
            </div>
            <p>À la fin, ton compte revient à l’offre gratuite.</p>
          </div>

          {plans.length > 0 ? (
            <div className="offer-period-list">
              {plans.map((plan) => {
                const continuer = userData.user
                  ? compteParent
                    ? `/parent/offres?plan=${plan.id}`
                    : `/paiement/choisir?plan=${plan.id}&retour=${encodeURIComponent(retour)}`
                  : `/connexion?plan=${plan.id}`;
                return (
                  <article className="offer-period" key={plan.id}>
                    <div className="offer-period-heading">
                      <h3>{NOMS_PERIODES[plan.period] ?? plan.period}</h3>
                      <span>{dureeForfait(plan.duration_days)}</span>
                    </div>
                    <p className="offer-period-price">{prix(plan.price_xof)}</p>
                    {libelleEconomieAnnuelle(plan, plans) ? <p className="offer-period-includes">{libelleEconomieAnnuelle(plan, plans)}</p> : null}
                    <p className="offer-period-includes">
                      Inclut les avantages {NOMS_OFFRES[formule]} présentés ci-dessus.
                    </p>
                    <Link
                      href={continuer}
                      className={`btn offer-period-button ${formule === "standard" ? "btn-standard" : "btn-premium"}`}
                    >
                      Choisir cette période
                    </Link>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="offer-empty" role="status">
              Aucun forfait actif n’est configuré pour cette formule pour le moment.
            </p>
          )}
        </section>

        <footer className="offer-page-footer">
          {userData.user ? (
            <Link href={retour}>Retour à mon espace abonnements</Link>
          ) : (
            <>
              <span>Déjà un compte ?</span>
              <Link href="/connexion">Se connecter</Link>
              <Link href="/inscription-eleve">Créer un compte élève</Link>
              <Link href="/inscription">Créer un compte parent</Link>
            </>
          )}
          <LiensLegaux />
        </footer>
      </div>
    </main>
  );
}
