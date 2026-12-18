"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { commander } from "../../parent/offres/actions";
import { dureeForfait, libelleEconomieAnnuelle } from "@/lib/abonnements-affichage";
import { DUREES, dureeInitiale, prixOffre, type CarteOffre, type Duree, type Forfait } from "./catalogue";

const ACCROCHES = {
  gratuit: "Découvrir la plateforme",
  standard: "Réviser plus régulièrement",
  premium: "Approfondir tes révisions",
};

export default function ComparateurOffres({
  offres,
  forfaits,
  offreActuelle,
  simulation = false,
}: {
  offres: CarteOffre[];
  forfaits: Forfait[];
  offreActuelle: CarteOffre["id"];
  simulation?: boolean;
}) {
  const [periode, choisir] = useState<Duree>(() => dureeInitiale(forfaits));
  return (
    <section aria-labelledby="lei-offres-titre">
      <div className="lei-offres-comparaison">
        <h2 id="lei-offres-titre">Compare les offres</h2>
        <fieldset className="lei-offres-periodes">
          <legend className="sr-only">Durée de l’abonnement</legend>
          {DUREES.map(({ id, titre }) => (
            <label key={id} className="lei-offres-periode">
              <input
                name="duree-offres"
                type="radio"
                checked={periode === id}
                onChange={() => choisir(id)}
                value={id}
                className="sr-only"
              />
              <span>{titre}</span>
            </label>
          ))}
        </fieldset>
      </div>
      <div className="lei-offres-grille">
        {offres.map(({ id, titre, avantages }) => {
          const selection = forfaits.filter((f) => f.tier === id && f.period === periode);
          return (
            <article className={`lei-offres-carte lei-offres-formule lei-offres-formule-${id}`} key={id}>
              <header className="lei-offres-carte-entete">
                <div><h3>{titre}</h3><p>{ACCROCHES[id]}</p></div>
                {id === "standard" && forfaits.some((f) => f.tier === id) ? (
                  <span className="lei-offres-badge lei-offres-badge-or">Recommandé</span>
                ) : null}
              </header>
              {offreActuelle === id ? <p className="lei-offres-actuelle"><Check size={15} aria-hidden="true" /> Ton offre actuelle</p> : null}
              <div className="lei-offres-prix" aria-live="polite" aria-atomic="true">
                {id === "gratuit" ? (
                  <><strong>{prixOffre(0)}</strong><span>Toujours disponible</span></>
                ) : selection.length > 0 ? selection.map((f) => (
                  <div key={f.id}>
                    <strong>{prixOffre(f.price_xof)}</strong>
                    <span>{dureeForfait(f.duration_days)}</span>
                    {!simulation && libelleEconomieAnnuelle(f, forfaits) ? <span>{libelleEconomieAnnuelle(f, forfaits)}</span> : null}
                  </div>
                )) : <span>Aucun forfait actif pour cette durée.</span>}
              </div>
              {avantages.length > 0 ? <ul className="lei-offres-avantages">
                {avantages.map((txt) => <li key={txt}><Check size={17} aria-hidden="true" /><span>{txt}</span></li>)}
              </ul> : <p className="lei-offres-indisponible">Les avantages ne sont pas renseignés.</p>}
              {!simulation && selection.length > 0 && id !== "gratuit" ? (
                <div className="lei-offres-actions">
                  {selection.map((f) => (
                    <form action={commander} key={f.id}>
                      <input type="hidden" name="plan_id" value={f.id} />
                      <button type="submit" className="lei-offres-bouton" aria-label={`Choisir ${titre} · ${dureeForfait(f.duration_days)} · ${prixOffre(f.price_xof)}`}>
                        {selection.length > 1 ? `Choisir · ${dureeForfait(f.duration_days)}` : `Choisir ${titre}`}
                      </button>
                    </form>
                  ))}
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
