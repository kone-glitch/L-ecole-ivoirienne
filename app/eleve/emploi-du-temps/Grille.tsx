import { heureLisible, JOURS } from "@/lib/emploi-du-temps";
import type { CreneauLu } from "@/lib/emploi-eleve";
import "./emploi.css";

export default function Grille({ creneaux, maintenant }: { creneaux: CreneauLu[]; maintenant: Date }) {
  const aujourdhui = maintenant.getUTCDay() || 7;
  return (
    <ul className="emploi-grille">
      {JOURS.map((nom, i) => {
        const cours = creneaux.filter((c) => c.jour === i + 1);
        return cours.length ? (
          <li key={nom} className={aujourdhui === i + 1 ? "est-aujourdhui" : undefined}>
            <h3>
              {nom} {aujourdhui === i + 1 ? <small>Aujourd’hui</small> : null}
            </h3>
            <ol>
              {cours.map((c) => (
                <li key={c.heure}>
                  <small>{heureLisible(c.heure)}</small>
                  <span>{c.matiere}</span>
                </li>
              ))}
            </ol>
          </li>
        ) : null;
      })}
    </ul>
  );
}
