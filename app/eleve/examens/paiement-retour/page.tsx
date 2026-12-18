import Link from "next/link";
import { redirect } from "next/navigation";
import { relireCommandeExamen } from "@/lib/paiement-examens";
import { accesQuiz } from "../../quiz/acces";
import "../../quiz/quiz.css";

export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const [{ p }, { userId }] = await Promise.all([searchParams, accesQuiz()]);
  const commande = p ? await relireCommandeExamen(userId, p) : null;
  if (!commande) redirect("/eleve/examens");
  return <main className="quiz-page">
    <h1 className="quiz-titre">Inscription à l’examen</h1>
    {commande.etat === "confirme" ? <p>Paiement de {commande.montant} FCFA confirmé. {commande.ferme ? "L’épreuve est déjà terminée. Garde ce reçu et contacte L’École Ivoirienne. Ne paie pas une seconde fois." : "Le sujet est accessible aux horaires annoncés."}</p> : commande.etat === "echec" ? <p>Le paiement n’a pas abouti. Tu peux revenir à l’examen pour réessayer.</p>
      : <p>Confirmation en cours. Si tu as déjà payé, ne règle pas à nouveau.</p>}
    {commande.etat === "en_cours" ? <Link className="student-button student-button-primary" href={`/eleve/examens/paiement-retour?p=${p}`}>Revérifier</Link> : null}
    <Link className="student-inline-link" href={`/eleve/examens/${commande.examen}`}>Revenir à l’examen</Link>
  </main>;
}
