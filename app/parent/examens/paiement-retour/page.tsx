import Link from "next/link";
import { redirect } from "next/navigation";
import { relireCommandeExamen } from "@/lib/paiement-examens";
import { accesExamensParent, UUID } from "../acces";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const [{ p }, { user }] = await Promise.all([searchParams, accesExamensParent()]);
  const commande = p && UUID.test(p) ? await relireCommandeExamen(user.id, p) : null;
  if (!commande) redirect("/parent/examens");
  return <main className="mx-auto max-w-3xl">
    <h1 className="text-2xl font-bold">Paiement du grand examen</h1>
    <p className="my-4" role="status">{commande.etat === "confirme"
      ? `Paiement de ${commande.montant} FCFA confirmé. ${commande.ferme ? "L’épreuve est déjà terminée. Conservez ce reçu et contactez L’École Ivoirienne. Ne payez pas une seconde fois." : "Le sujet est accessible aux horaires annoncés depuis le compte de votre enfant."}`
      : commande.etat === "echec" ? "Le paiement n’a pas abouti. Vous pouvez retourner à la liste pour réessayer."
      : "Confirmation en cours. Si vous avez déjà payé, ne réglez pas de nouveau."}</p>
    <div className="flex flex-wrap gap-2">
      {commande.etat === "en_cours" ? <Link className="parent-button parent-button-primary" href={`/parent/examens/paiement-retour?p=${p}`}>Revérifier</Link> : null}
      <Link className="parent-button parent-button-secondary" href={commande.eleve ? `/parent/examens?enfant=${commande.eleve}` : "/parent/examens"}>Revenir aux grands examens</Link>
    </div>
  </main>;
}
