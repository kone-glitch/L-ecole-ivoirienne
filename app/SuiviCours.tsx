import Link from "next/link";
import { commenceEnRetard, etatCours, heureLisible, type EtatCours, type Seance } from "@/lib/emploi-du-temps";
import { lireEmploi } from "@/lib/emploi-eleve";
import Grille from "./eleve/emploi-du-temps/Grille";
import "./suivi.css";

const jour = (d: string) =>
  new Date(d).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Abidjan" });
const VISIBLES = 12;

const ETATS: Partial<Record<EtatCours, { texte: string; classe?: string }>> = {
  fait: { texte: "Fait", classe: "est-hausse" },
  commence: { texte: "Commencé, pas fini" },
  manque: { texte: "Manqué", classe: "est-baisse" },
};

function Lignes({ cours, maintenant }: { cours: Seance[]; maintenant: Date }) {
  return (
    <ul className="suivi-essais">
      {cours.map((s) => {
        const etat = ETATS[etatCours(s, maintenant)];
        return (
          <li key={s.id}>
            <div>
              <strong>{s.titre ?? s.matiere}</strong>
              <small>
                {s.titre ? `${s.matiere} · ` : ""}
                {jour(s.jour)}, {heureLisible(s.heure)}
              </small>
            </div>
            <div>
              <small className={etat?.classe}>{etat?.texte}</small>
              {s.etat === "a_faire" ? null : <small>{commenceEnRetard(s) ? "En retard" : "À l’heure"}</small>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Cours des 4 dernières semaines, et emploi du temps pour le parent.
 * La page appelante a déjà vérifié que l'élève est la personne connectée, ou l'enfant de ce parent.
 */
export default async function SuiviCours({ eleveId, pour }: { eleveId: string; pour: "eleve" | "parent" }) {
  const e = await lireEmploi(eleveId);
  if (!e)
    return (
      <p role="alert" className="suivi-vide">
        L’emploi du temps et les cours ne sont pas disponibles pour l’instant.
      </p>
    );
  const { maintenant } = e;
  // Un cours d'aujourd'hui pas encore commencé n'est pas manqué : il n'est pas compté.
  const cours = e.seances.filter((s) => ETATS[etatCours(s, maintenant)]);
  const combien = (etat: EtatCours) => cours.filter((s) => etatCours(s, maintenant) === etat).length;
  if (pour === "eleve" && !cours.length) return null;

  return (
    <div className="suivi">
      {pour === "parent" ? (
        <section className="suivi-carte">
          <h2>Emploi du temps</h2>
          {!e.matieres.length ? (
            <p>
              L’emploi du temps et les cours du jour sont réservés aux offres Standard, Premium et LEI Spécial.{" "}
              <Link href="/parent/offres" className="font-bold underline">
                Voir les abonnements
              </Link>
            </p>
          ) : e.emploi ? (
            <>
              <Grille creneaux={e.creneaux} maintenant={maintenant} />
              <p className="suivi-aide">Un cours dure 45 minutes. Il s’ouvre à l’heure prévue et se commence le jour même.</p>
            </>
          ) : (
            <p>Votre enfant n’a pas encore créé son emploi du temps. Il le fait dans son espace, rubrique « Emploi du temps ».</p>
          )}
        </section>
      ) : null}
      {cours.length ? (
        <section className="suivi-carte">
          <h2>Cours des 4 dernières semaines</h2>
          <dl className="suivi-chiffres">
            <div>
              <dt>Faits</dt>
              <dd>
                {combien("fait")}
                <small>/{cours.length}</small>
              </dd>
            </div>
            <div>
              <dt>Pas finis</dt>
              <dd>{combien("commence")}</dd>
            </div>
            <div>
              <dt>Manqués</dt>
              <dd>{combien("manque")}</dd>
            </div>
          </dl>
          <div className="emploi-historique">
            <Lignes cours={cours.slice(0, VISIBLES)} maintenant={maintenant} />
            {cours.length > VISIBLES ? (
              <details>
                <summary>Voir les cours plus anciens ({cours.length - VISIBLES})</summary>
                <Lignes cours={cours.slice(VISIBLES)} maintenant={maintenant} />
              </details>
            ) : null}
          </div>
        </section>
      ) : e.emploi && e.matieres.length ? (
        <p className="suivi-vide">Aucun cours fait ou manqué pour l’instant. L’avancée de votre enfant s’affichera ici.</p>
      ) : null}
    </div>
  );
}
