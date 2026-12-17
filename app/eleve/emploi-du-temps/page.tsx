import { offresAvec } from "@/lib/classe-examens";
import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  aReprendre,
  dateDuJour,
  debutDuCours,
  etatCours,
  heureLisible,
  ilYA,
  JOURS,
  prochainChangement,
  prochainCreneau,
  type Seance,
} from "@/lib/emploi-du-temps";
import { coursDuJour, lireEmploi } from "@/lib/emploi-eleve";
import { createClient } from "@/lib/supabase/server";
import SuiviCours from "../../SuiviCours";
import Actualiser from "./Actualiser";
import CarteCours from "./CarteCours";
import EmploiClasse from "./EmploiClasse";
import FormEmploi from "./FormEmploi";
import Grille from "./Grille";
import "../quiz/quiz.css";
import "./emploi.css";

const ERREURS: Record<string, string> = {
  tot: "Ce cours n’est pas encore ouvert. Reviens à l’heure prévue.",
  passee: "Le jour de ce cours est passé. Regarde tes prochains cours ci-dessous.",
  abonnement: "Ton abonnement actuel ne comprend pas ce cours.",
  indisponible: "L’action n’a pas pu être faite. Réessaie dans un instant.",
  attente: "Tu as déjà changé ton emploi du temps cette semaine.",
  langue: "Choisis ta langue, puis enregistre.",
  jours: "Choisis plus de jours, pour avoir toutes tes matières dans la semaine.",
  heure: "Choisis une heure de début entre 5 h et 20 h.",
};

const dateLongue = (d: string | Date) =>
  new Date(d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Abidjan" });

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; ok?: string }> }) {
  const { erreur, ok } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/connexion?retour=${encodeURIComponent("/eleve/emploi-du-temps")}`);
  const { data: moi } = await supabase.from("profiles").select("role, level_id").eq("id", user.id).single();
  if (moi?.role !== "student") redirect("/parent");
  if (!moi.level_id) redirect("/candidat");

  const cadre = (contenu: ReactNode) => (
    <main className="quiz-page">
      <header className="student-page-header">
        <div>
          <span className="student-page-eyebrow">Mes cours</span>
          <h1 className="font-display text-3xl font-extrabold leading-tight">Emploi du temps</h1>
          <p>Viens à l’heure prévue : ton tuteur te donne le cours du jour.</p>
        </div>
      </header>
      {erreur && ERREURS[erreur] ? (
        <p role="alert" className="quiz-alerte">
          {ERREURS[erreur]}
        </p>
      ) : null}
      {contenu}
    </main>
  );

  const e = await lireEmploi(user.id);
  if (!e)
    return cadre(
      <p className="student-empty-state" role="alert">
        L’emploi du temps n’est pas disponible pour l’instant. Réessaie plus tard. Ton tuteur reste ouvert.
      </p>,
    );

  if (!e.matieres.length) {
    const { data: offre } = await supabase.rpc("current_tier", { p_user: user.id });
    return cadre(
      offre === "standard" || offre === "premium" ? (
        <p className="student-empty-state" role="status">
          Les matières de ta classe ne sont pas encore prêtes. Réessaie plus tard.
        </p>
      ) : e.classe ? (
        <section className="quiz-carte emploi-section">
          <h2>L’emploi du temps de ta classe</h2>
          <EmploiClasse eleveId={user.id} depuis="emploi" />
        </section>
      ) : (
        <div className="student-empty-state quiz-ferme" role="status">
          <p>
            <strong>Réservé aux offres {await offresAvec("cours_du_jour")}.</strong>
          </p>
          <p>L’emploi du temps n’est pas compris dans ton abonnement. Ton tuteur reste disponible.</p>
          <Link href="/eleve/offres" className="student-button student-button-primary">
            Voir les abonnements
          </Link>
        </div>
      ),
    );
  }

  if (!e.emploi && e.classe)
    return cadre(
      <section className="quiz-carte emploi-section">
        <h2>L’emploi du temps de ta classe</h2>
        <EmploiClasse eleveId={user.id} depuis="emploi" />
      </section>,
    );
  if (!e.emploi)
    return cadre(
      <section className="quiz-carte emploi-section">
        <h2>Crée ton emploi du temps</h2>
        <p className="emploi-aide">
          Choisis tes jours et ton heure : toutes tes matières y seront. Un cours dure 45 minutes, avec 10 minutes de pause
          avant le suivant.
        </p>
        <FormEmploi matieres={e.matieres} texte="Créer mon emploi du temps" />
      </section>,
    );

  const { maintenant } = e;
  const cours = coursDuJour(e);
  const verrouille = cours.find((s) => etatCours(s, maintenant) === "verrouille");
  const suivant = prochainCreneau(e.creneaux, maintenant);
  const aFinir = e.seances.filter(
    (s) => s.etat === "commencee" && s.titre && s.jour < dateDuJour(maintenant) && s.jour >= ilYA(7, maintenant),
  );
  const manques = aReprendre(e.seances, maintenant);
  const attente = prochainChangement(e.emploi.modifie_le, maintenant);
  const formulaire = (
    <FormEmploi
      key={e.emploi.modifie_le}
      matieres={e.matieres}
      jours={e.emploi.jours}
      heure={e.emploi.heure.slice(0, 5)}
      texte="Enregistrer le changement"
    />
  );
  const anciens = (titre: string, liste: Seance[]) =>
    liste.length ? (
      <section className="emploi-section">
        <h2>{titre}</h2>
        <ul className="emploi-liste">
          {liste.map((s) => (
            <CarteCours key={s.id} cours={s} maintenant={maintenant} date={dateLongue(s.jour)} officiel={Boolean(e.classe)} />
          ))}
        </ul>
      </section>
    ) : null;

  return cadre(
    <>
      {verrouille ? <Actualiser dans={debutDuCours(verrouille) - maintenant.getTime()} /> : null}
      {ok ? (
        <p role="status" className="emploi-ok">
          Ton emploi du temps est enregistré. Sois à l’heure !
        </p>
      ) : null}

      {e.change && !e.classe ? (
        <section className="quiz-carte emploi-section">
          <h2>Refais ton emploi du temps</h2>
          <p className="emploi-aide">Ta classe ou tes matières ont changé. Tu peux le refaire maintenant, sans attendre.</p>
          {formulaire}
        </section>
      ) : null}

      <section className="emploi-section">
        <h2>Aujourd’hui, {dateLongue(maintenant)}</h2>
        {cours.length ? (
          <ul className="emploi-liste">
            {cours.map((s) => (
              <CarteCours key={s.id} cours={s} maintenant={maintenant} />
            ))}
          </ul>
        ) : (
          <p className="student-empty-state">
            Pas de cours prévu.
            {suivant
              ? ` Prochain cours : ${JOURS[suivant.jour - 1].toLowerCase()} à ${heureLisible(suivant.heure)}, ${suivant.matiere}.`
              : ""}
          </p>
        )}
      </section>

      {anciens("À finir", aFinir)}
      {anciens("Cours manqués", manques)}

      <section className="emploi-section">
        <h2>Ma semaine</h2>
        {e.classe ? <EmploiClasse eleveId={user.id} depuis="emploi" /> : <Grille creneaux={e.creneaux} maintenant={maintenant} />}
        {e.change || e.classe ? null : attente ? (
          <p className="emploi-aide">
            Ton emploi du temps est strict. Tu pourras le changer à partir du {dateLongue(attente)} à{" "}
            {heureLisible(attente.toISOString().slice(11, 16))}.
          </p>
        ) : (
          <details className="quiz-carte emploi-changer">
            <summary>Changer mon emploi du temps</summary>
            {formulaire}
          </details>
        )}
      </section>

      <SuiviCours eleveId={user.id} pour="eleve" />
    </>,
  );
}
