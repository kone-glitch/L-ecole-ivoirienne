import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { etatCours, heureLisible, JOURS, prochainCreneau } from "@/lib/emploi-du-temps";
import { coursDuJour, lireEmploi, type EmploiEleve } from "@/lib/emploi-eleve";
import "./quiz/quiz.css";

function annonce(e: EmploiEleve): { titre: string; texte: string; bouton: string } {
  if (e.classe && (!e.emploi || e.change))
    return {
      titre: e.emploi ? "Ton emploi du temps a changé" : "L’emploi du temps de ta classe est prêt",
      texte: e.emploi ? "Mets-le à jour en un clic." : "Enregistre-le en un clic : ton tuteur te donnera un cours à chaque séance.",
      bouton: "Voir mon emploi du temps",
    };
  if (!e.emploi)
    return {
      titre: "Crée ton emploi du temps",
      texte: "Choisis tes jours et ton heure : ton tuteur te donnera un cours à chaque séance.",
      bouton: "Créer mon emploi du temps",
    };
  if (e.change)
    return {
      titre: "Ton emploi du temps est à refaire",
      texte: "Ta classe ou tes matières ont changé.",
      bouton: "Refaire mon emploi du temps",
    };
  const cours = coursDuJour(e);
  // D'abord un cours commencé, puis un cours déjà ouvert, puis le prochain.
  const prochain = cours.find((s) => s.etat === "commencee") ?? cours.find((s) => s.etat === "a_faire");
  if (!prochain) {
    const suivant = prochainCreneau(e.creneaux, e.maintenant);
    return {
      titre: cours.length ? "Tes cours du jour sont finis. Bravo !" : "Pas de cours aujourd’hui",
      texte: suivant
        ? `Prochain cours : ${JOURS[suivant.jour - 1].toLowerCase()} à ${heureLisible(suivant.heure)}, ${suivant.matiere}.`
        : "",
      bouton: "Voir mon emploi du temps",
    };
  }
  const titre = `Cours du jour : ${prochain.matiere}`;
  const heure = heureLisible(prochain.heure);
  switch (etatCours(prochain, e.maintenant)) {
    case "commence":
      return { titre, texte: "Tu l’as commencé. Termine-le, puis dis que tu as fini.", bouton: "Aller au cours" };
    case "verrouille":
      return { titre, texte: `Rendez-vous aujourd’hui à ${heure}.`, bouton: "Voir mon emploi du temps" };
    case "en_retard":
      return { titre, texte: `Il était prévu à ${heure}. Commence-le aujourd’hui, sinon il sera manqué.`, bouton: "Aller au cours" };
    default:
      return { titre, texte: "C’est l’heure ! Tu peux le commencer.", bouton: "Aller au cours" };
  }
}

/** Rappel du prochain cours. Rien pour l'offre Gratuit, ni si la lecture échoue. */
export default async function CoursDuJour({ userId }: { userId: string }) {
  const e = await lireEmploi(userId);
  if (!e?.matieres.length) return null;
  const { titre, texte, bouton } = annonce(e);
  return (
    <section className="student-dashboard-extra" aria-label="Cours du jour">
      <div className="quiz-reprise examen-annonce">
        <div>
          <p>
            <CalendarClock size={17} aria-hidden="true" className="examen-cadenas" /> <strong>{titre}</strong>
          </p>
          <p>{texte}</p>
        </div>
        <Link href="/eleve/emploi-du-temps" className="student-button student-button-primary">
          {bouton}
        </Link>
      </div>
    </section>
  );
}
