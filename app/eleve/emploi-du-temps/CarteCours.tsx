import Link from "next/link";
import { Lock } from "lucide-react";
import { commenceEnRetard, etatCours, finDuCours, heureLisible, type EtatCours, type Seance } from "@/lib/emploi-du-temps";
import BoutonCours from "../tuteur/BoutonCours";
import { commencerCours, finirCours } from "../tuteur/cours-actions";

const ETATS: Record<EtatCours, string> = {
  verrouille: "Verrouillé",
  a_commencer: "À commencer",
  en_retard: "En retard",
  commence: "Commencé",
  fait: "Fait",
  manque: "Manqué",
};

/** Un cours, son état et ce que l'élève peut faire maintenant. */
export default function CarteCours({ cours, maintenant, date, officiel = false }: { cours: Seance; maintenant: Date; date?: string; officiel?: boolean }) {
  const etat = etatCours(cours, maintenant);
  const lien = cours.conversation_id ? `/eleve/tuteur?c=${cours.conversation_id}&seance=${cours.id}` : null;
  // Commencé mais sans conversation : la leçon n'a pas pu être donnée, l'élève la redemande. Le jour même seulement.
  const ouvrable = etat === "a_commencer" || etat === "en_retard" || (etat === "commence" && !lien && !date);
  const boutons = [
    ouvrable ? (
      <form key="ouvrir" action={commencerCours}>
        <input type="hidden" name="seance" value={cours.id} />
        <BoutonCours attente="Ton cours se prépare…">{etat === "commence" ? "Continuer" : "Commencer le cours"}</BoutonCours>
      </form>
    ) : null,
    lien ? (
      <Link
        key="lien"
        href={lien}
        className={`student-button ${etat === "commence" ? "student-button-primary" : "student-button-secondary"}`}
      >
        {etat === "commence" ? "Continuer" : "Revoir"}
      </Link>
    ) : null,
    etat === "commence" && cours.titre ? (
      <form key="finir" action={finirCours}>
        <input type="hidden" name="seance" value={cours.id} />
        <BoutonCours attente="Enregistrement…" className="student-button student-button-secondary">
          J’ai fini le cours
        </BoutonCours>
      </form>
    ) : null,
  ].filter(Boolean);

  return (
    <li className={`emploi-cours est-${etat}`}>
      <div className="emploi-cours-texte">
        <small>
          {date ? `${date}, ` : ""}
          {heureLisible(cours.heure)} à {heureLisible(finDuCours(cours.heure))}
        </small>
        <strong>{cours.matiere}</strong>
        {cours.titre ? <span>{cours.titre}</span> : null}
        {etat === "verrouille" ? <small>Ce cours s’ouvre à {heureLisible(cours.heure)}.</small> : null}
        {etat === "en_retard" ? <small>Commence-le aujourd’hui, sinon il sera compté manqué.</small> : null}
        {etat === "manque" ? <small>{officiel ? "Rattrape-le : la leçon reste ouverte dans ta bibliothèque." : "Il sera repris à ta prochaine séance de cette matière."}</small> : null}
        {commenceEnRetard(cours) ? <small>Commencé en retard.</small> : null}
      </div>
      <span className="emploi-etat">
        {etat === "verrouille" ? <Lock size={13} aria-hidden="true" /> : null}
        {ETATS[etat]}
      </span>
      {boutons.length ? <div className="emploi-actions">{boutons}</div> : null}
    </li>
  );
}
