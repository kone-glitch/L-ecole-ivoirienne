import Link from "next/link";
import { CalendarClock, CheckCircle2 } from "lucide-react";
import { leconConnue } from "@/lib/cours-du-jour";
import { titreLecon } from "@/lib/lecons";
import type { Seance } from "@/lib/cours-eleve";
import BoutonCopie from "../telechargements/BoutonCopie";
import BoutonCours from "./BoutonCours";
import { commencerCours, finirCours } from "./cours-actions";

/** Cours du jour en tête de la conversation. `donne` : le tuteur a déjà écrit le cours. */
export default function CarteCours({ seance, eleve, nom, donne }: { seance: Seance; eleve: string; nom: string; donne: boolean }) {
  const lecon = leconConnue(seance.titre);
  return (
    <section className="cours-carte" aria-labelledby="cours-du-jour">
      <h2 id="cours-du-jour">
        <CalendarClock size={19} aria-hidden="true" />
        <span>Cours du jour : {seance.matiere}{lecon ? `, ${titreLecon(seance.numero, lecon)}` : ""}</span>
      </h2>
      {donne ? (
        <>
          <p>Lis ton cours, puis pose tes questions en bas de la page. {seance.lecon_no ? "" : "Écris « continue » s’il reste une suite. "}Télécharge-le : il reste ici au moins 30 jours.</p>
          <div className="cours-actions">
            <BoutonCopie id={seance.id} eleve={eleve} titre={lecon ? titreLecon(seance.numero, lecon) : seance.matiere}
              matiere={seance.matiere} numero={seance.numero} libelle="Télécharger le cours" genre="cours" />
            {seance.etat === "faite" ? (
              <p className="cours-fini"><CheckCircle2 size={17} aria-hidden="true" /> Cours fini</p>
            ) : (
              <form action={finirCours}>
                <input type="hidden" name="seance" value={seance.id} />
                <BoutonCours attente="Enregistrement…">J’ai fini le cours</BoutonCours>
              </form>
            )}
          </div>
        </>
      ) : seance.jour < new Date().toISOString().slice(0, 10) ? (
        <p>
          {seance.titre ? (
            <>Le texte de ce cours n’est plus sur le site. Cherche-le dans <Link href="/eleve/telechargements">Mes téléchargements</Link>.</>
          ) : (
            <>Le jour de ce cours est passé. Regarde la suite dans <Link href="/eleve/emploi-du-temps">ton emploi du temps</Link>.</>
          )}
        </p>
      ) : (
        <>
          <p role="status">
            {seance.conversation_id
              ? `${nom} prépare ton cours. Attends une minute, puis appuie sur le bouton.`
              : `${nom} n’a pas encore donné ce cours. La préparation prend environ une minute.`}
          </p>
          <div className="cours-actions">
            <form action={commencerCours}>
              <input type="hidden" name="seance" value={seance.id} />
              <BoutonCours attente="Préparation du cours…">{seance.conversation_id ? "Voir mon cours" : "Commencer le cours"}</BoutonCours>
            </form>
            <Link href="/eleve/emploi-du-temps" className="student-button student-button-secondary">Mon emploi du temps</Link>
          </div>
        </>
      )}
    </section>
  );
}
