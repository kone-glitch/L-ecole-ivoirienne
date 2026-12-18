import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Lock, MessageCircle } from "lucide-react";
import { dateLisible, dureeLisible, etatExamen, limitePaiementExamen } from "@/lib/examens";
import { createAdminClient } from "@/lib/supabase/admin";
import Maths from "../../tuteur/Maths";
import { accesQuiz } from "../../quiz/acces";
import BoutonCorriger from "../../quiz/BoutonCorriger";
import { commencerExamen, payerExamen } from "../actions";
import { accesSujetExamen, achatExamenConfirme, examenCheckoutDisponible, fournisseurExamen } from "@/lib/paiement-examens";
import TempsGrandExamen from "./TempsGrandExamen";
import "../../quiz/quiz.css";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ paiement?: string }> }) {
  const [{ id }, { paiement }, { userId, niveauId, peut }] = await Promise.all([params, searchParams, accesQuiz()]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/eleve/examens");
  const admin = createAdminClient();
  const { data: examen } = await admin
    .from("quiz")
    .select("id, title, subject_id, offre, duree_minutes, giga, prix_unitaire_xof, edition_paiement, ouvre_le, ferme_le, communique, paiements_verrouilles, paiements_fin, quiz_questions(count)")
    .eq("id", id)
    .eq("published", true)
    .eq("level_id", niveauId ?? 0)
    .not("duree_minutes", "is", null)
    .maybeSingle();
  if (!examen) redirect("/eleve/examens");
  if (examen.prix_unitaire_xof == null && !peut(examen.subject_id, examen.offre)) {
    return <main className="quiz-page">
      <h1 className="quiz-titre">{examen.title}</h1>
      <p role="status">Cet examen est réservé aux élèves dont l’abonnement donne accès à cette matière.</p>
      <Link href="/eleve/offres" className="student-button student-button-primary">Voir les abonnements</Link>
    </main>;
  }
  if (!examen.giga) {
    const { data: format, error: erreurFormat } = await admin.from("examens_rediges").select("quiz_id").eq("quiz_id", id).maybeSingle();
    if (erreurFormat) redirect("/eleve/examens?erreur=indisponible");
    if (format) redirect(`/eleve/examens/redige/${id}`);
  }
  const total = (examen.quiz_questions as unknown as { count: number }[])[0]?.count ?? 0;
  const etat = etatExamen(examen.ouvre_le, examen.ferme_le);
  if (etat === "ferme") redirect("/eleve/examens?erreur=ferme");
  const prix = examen.prix_unitaire_xof as number | null;
  const finPaiement = limitePaiementExamen(examen.ouvre_le, examen.ferme_le, examen.paiements_fin);
  const paiementOuvert = etat === "ouvert" && !examen.paiements_verrouilles && Date.now() < finPaiement;
  const achat = prix == null || await achatExamenConfirme(userId, examen.id);
  const { data: enCours } = prix !== null && !achat && examen.edition_paiement
    ? await admin.from("examen_paiements").select("id, montant_xof, payeur_id").eq("quiz_id",examen.id)
      .eq("eleve_id",userId).eq("edition",examen.edition_paiement).eq("fournisseur",fournisseurExamen())
      .eq("etat","en_cours").maybeSingle()
    : { data: null };
  const moiPayeur = enCours?.payeur_id === userId;
  const peutComposer = achat && etat === "ouvert" && await accesSujetExamen(userId, examen.id);
  // Le sujet n'est lu dans la base qu'une fois l'examen ouvert : avant, il ne peut pas arriver dans la page.
  const { data: sujet } =
    examen.giga && peutComposer
      ? await admin.from("quiz").select("sujet").eq("id", examen.id).maybeSingle()
      : { data: null };
  const { data: sessions } = await admin
    .from("examen_sessions")
    .select("id, termine, started_at")
    .eq("student_id", userId)
    .eq("quiz_id", examen.id);
  const rendue = (sessions ?? []).some((s) => s.termine && Date.parse(s.started_at) >= Date.parse(examen.ouvre_le));

  return (
    <main className="quiz-page">
      <Link href="/eleve/examens" className="student-inline-link">
        <ArrowLeft size={16} aria-hidden="true" /> Tous les examens blancs
      </Link>
      <h1 className="quiz-titre">{examen.title}</h1>
      <p className="quiz-consigne">
        {dureeLisible(examen.duree_minutes)}
        {total ? ` · ${total} question${total > 1 ? "s" : ""}` : ""} · ferme le {dateLisible(examen.ferme_le)}
      </p>
      {prix !== null && achat ? <p role="status" className="quiz-reprise">Inscription confirmée.</p> : null}
      {examen.communique && achat ? (
        <section className="quiz-carte examen-communique">
          <h2>Communiqué</h2>
          <p>{examen.communique}</p>
        </section>
      ) : null}
      {sujet?.sujet ? (
        <>
          <TempsGrandExamen fin={examen.ferme_le} />
          <section className="examen-exercice examen-sujet-ecrit">
            <h2>Sujet</h2>
            <p>
              <Maths texte={sujet.sujet} />
            </p>
          </section>
          <section className="quiz-carte examen-communique">
            <h2>Déposer ta copie</h2>
            <ol className="quiz-notions examen-etapes">
              <li>Compose sur feuille et écris ton nom sur chaque page.</li>
              <li>Prends tes pages en photo, bien lisibles.</li>
              <li>Appuie sur le bouton et envoie tes photos.</li>
            </ol>
            <p>
              Dépose avant le {dateLisible(examen.ferme_le)} : après, le lien ne marche plus. Dans un groupe, les autres membres
              voient ton numéro et ta copie.
            </p>
            <a href={`/eleve/examens/${examen.id}/groupe`} target="_blank" rel="noopener noreferrer" className="student-button student-button-primary">
              <MessageCircle size={17} aria-hidden="true" /> Déposer ma copie sur WhatsApp
            </a>
          </section>
        </>
      ) : null}
      {!achat && prix != null ? (
        <section className="quiz-carte examen-communique" aria-label="Inscription à l’examen">
          <h2>{enCours ? "Règlement engagé" : `Inscription : ${prix} FCFA`}</h2>
          <p>Ce paiement concerne uniquement cet examen. Le sujet et, si nécessaire, le lien de dépôt deviennent accessibles à l’ouverture après confirmation.</p>
          {paiement === "indisponible" ? <p role="alert">Le règlement n’a pas pu démarrer. Vérifie le montant et les horaires, puis réessaie ; si tu as déjà payé, ne paie pas une seconde fois et contacte le support.</p> : null}
          {paiement === "email" ? <p role="alert">Renseigne et confirme une adresse email dans ton compte pour recevoir le justificatif.</p> : null}
          {etat === "avenir" ? <p>Inscriptions à partir du {dateLisible(examen.ouvre_le)}.</p> : null}
          {paiementOuvert ? <p>Inscriptions jusqu’au {dateLisible(new Date(finPaiement).toISOString())}. Tous les élèves rendent leur copie avant la même heure.</p> : null}
          {enCours && !moiPayeur ? <p>Un règlement est déjà engagé. Ne paie pas une seconde fois.</p>
            : enCours && moiPayeur && !paiementOuvert ? <Link href={`/eleve/examens/paiement-retour?p=${enCours.id}`}>Vérifier mon règlement de {enCours.montant_xof} FCFA</Link>
            : paiementOuvert && examenCheckoutDisponible(prix) ? <form action={payerExamen} className="quiz-actions">
            <input type="hidden" name="examen" value={examen.id} />
            <input type="hidden" name="tarifAffiche" value={enCours?.montant_xof ?? prix} />
            <BoutonCorriger texte={enCours ? `Retrouver mon règlement de ${enCours.montant_xof} FCFA` : `Régler ${prix} FCFA`} attente="Vérification…" />
          </form> : etat === "avenir" ? null : <p>Les nouvelles inscriptions ne sont pas disponibles pour le moment.</p>}
        </section>
      ) : etat === "avenir" ? (
        <p role="status" className="quiz-reprise">
          <span>
            <Lock size={16} aria-hidden="true" className="examen-cadenas" /> <strong>Sujet verrouillé.</strong> Il s’ouvre le{" "}
            {dateLisible(examen.ouvre_le)}. Reviens à cette heure-là.
          </span>
        </p>
      ) : examen.giga || !peutComposer ? null : rendue ? (
        <p role="status" className="quiz-reprise">
          <span>
            <strong>Ta copie est rendue.</strong> Ta note et la correction s’affichent le {dateLisible(examen.ferme_le)}.
          </span>
        </p>
      ) : (
        <>
          <section className="quiz-carte">
            <h2>Avant de commencer</h2>
            <ul className="quiz-notions">
              <li>Prépare une feuille de brouillon : les questions demandent de vrais calculs.</li>
              <li>Le temps démarre dès que tu appuies sur « Commencer » et ne s’arrête pas, même si tu fermes la page.</li>
              <li>Tu ne peux composer qu’une seule fois.</li>
              <li>Tes réponses s’enregistrent au fur et à mesure. Tu peux revenir et continuer.</li>
              <li>À la fin du temps, ou à la fermeture de l’examen, ta copie est rendue automatiquement.</li>
            </ul>
          </section>
          <form action={commencerExamen} className="quiz-actions">
            <input type="hidden" name="examen" value={examen.id} />
            <BoutonCorriger texte="Commencer" attente="Préparation…" />
          </form>
        </>
      )}
    </main>
  );
}
