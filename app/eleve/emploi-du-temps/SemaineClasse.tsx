import { Lock, LockOpen } from "lucide-react";
import type { CoursPrevu } from "@/lib/emploi-classe";
import { heureLisible, JOURS } from "@/lib/emploi-du-temps";
import "./emploi.css";

const jourCourt = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });

/** Les sept prochains jours de la classe. Le titre d'une leçon fermée n'est pas montré. */
export default function SemaineClasse({ semaine, maintenant }: { semaine: CoursPrevu[]; maintenant: Date }) {
  const aujourdhui = maintenant.toISOString().slice(0, 10);
  const jours = [...new Set(semaine.map((c) => c.date))];
  return (
    <ul className="emploi-grille">
      {jours.map((date) => (
        <li key={date} className={date === aujourdhui ? "est-aujourdhui" : undefined}>
          <h3>
            {JOURS[(new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7]} <small>{date === aujourdhui ? "Aujourd’hui" : jourCourt(date)}</small>
          </h3>
          <ol>
            {semaine.filter((c) => c.date === date).map((c) => {
              const ouverte = Date.parse(`${c.date}T${c.heure}:00Z`) <= maintenant.getTime();
              return (
                <li key={c.heure}>
                  <small>{heureLisible(c.heure)}</small>
                  {c.matieres.map((m, i) => (
                    <span key={m.id}>
                      {i ? "ou " : ""}{m.nom}
                      {m.lecon ? (
                        <small className="emploi-lecon">
                          {ouverte ? <LockOpen size={12} aria-hidden="true" /> : <Lock size={12} aria-hidden="true" />} Leçon {m.lecon}{ouverte ? "" : <span className="sr-only">, à cette heure</span>}
                        </small>
                      ) : null}
                    </span>
                  ))}
                </li>
              );
            })}
          </ol>
        </li>
      ))}
    </ul>
  );
}
