import Link from "next/link";
import { Check, ShieldCheck } from "lucide-react";
import { avantagesOffre, dureeForfait, libelleEconomieAnnuelle, NOMS_OFFRES, SANS_BIBLIOTHEQUE, type LimitesOffre } from "@/lib/abonnements-affichage";

export type ForfaitPublic = { id: number; tier: string; period: string; price_xof: number; duration_days: number };
const PERIODES = [["jour","Jour"],["semaine","Semaine"],["mois","Mois"],["annee","An"]] as const;
const OFFRES = ["gratuit","standard","premium"] as const;
const format = new Intl.NumberFormat("fr-FR");

export default function TarifsAccueil({ limites, plans, bibliotheque }: {
  limites: LimitesOffre[]; plans: ForfaitPublic[]; bibliotheque: boolean;
}) {
  const initiale = plans.some((f) => f.period === "mois") ? "mois"
    : PERIODES.find(([p]) => plans.some((f) => f.period === p))?.[0] ?? "mois";
  return (
    <section id="tarifs" className="lei-public-section lei-public-pricing" aria-labelledby="lei-prix-titre">
      <div className="lei-public-heading">
        <span className="lei-public-kicker">Abonnements</span>
        <h2 id="lei-prix-titre">Des offres claires, sans surprise</h2>
        <p>Compare les tarifs, les durées et les avantages de chaque formule.</p>
      </div>
      <fieldset className="lei-public-periods">
        <legend className="sr-only">Durée de l’abonnement</legend>
        {PERIODES.map(([id,label]) => (
          <label key={id}>
            <input className="sr-only" type="radio" name="duree-accueil" value={id} defaultChecked={initiale === id} />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      <div className="lei-public-pricing-grid">
        {OFFRES.map((offre) => {
          const nom = NOMS_OFFRES[offre];
          const avantages = avantagesOffre(limites.find((l) => l.tier === offre), bibliotheque).map((p) =>
            p === SANS_BIBLIOTHEQUE && bibliotheque ? "Aperçu gratuit de cours selon ta classe, sans quiz ni examens" : p);
          return (
            <article key={offre} className={"lei-public-card lei-public-plan lei-public-plan-" + offre}>
              <header>
                <h3>{nom}</h3>
                {offre === "standard" && plans.some((f) => f.tier === offre) ? <span className="lei-public-pill">Recommandé</span> : null}
              </header>
              {offre === "gratuit" ? (
                <div className="lei-public-prices"><strong>0 FCFA</strong><span>Sans paiement</span></div>
              ) : PERIODES.map(([periode]) => {
                const choix = plans.filter((f) => f.tier === offre && f.period === periode);
                return (
                  <div key={periode} className="lei-public-prices" data-public-period={periode}>
                    {choix.length ? choix.map((f) => (
                      <div key={f.id}><strong>{format.format(f.price_xof)} FCFA</strong><span>{dureeForfait(f.duration_days)}</span>{libelleEconomieAnnuelle(f, plans) ? <span>{libelleEconomieAnnuelle(f, plans)}</span> : null}</div>
                    )) : <span>Pas de forfait actif pour cette durée.</span>}
                  </div>
                );
              })}
              {avantages.length ? <ul>{avantages.map((p) => <li key={p}><Check size={16} aria-hidden="true" /><span>{p}</span></li>)}</ul>
                : <p className="lei-public-muted">Les avantages de cette offre sont momentanément indisponibles.</p>}
              <Link href={offre === "gratuit" ? "/inscription-eleve" : "/offres/" + offre}
                className={"lei-public-button " + (offre === "standard" ? "is-primary" : "is-outline")}>
                {offre === "gratuit" ? "Commencer gratuitement" : "Voir l’offre " + nom}
              </Link>
            </article>
          );
        })}
      </div>
      <p className="lei-public-pay-note"><ShieldCheck aria-hidden="true" size={19} /> Le montant final et les moyens de paiement disponibles sont indiqués avant confirmation.</p>
    </section>
  );
}
