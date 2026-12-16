import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import Actualiser from "./Actualiser";
import { reconcilierPaiementSasPay } from "@/lib/paiement-saspay";

export const dynamic = "force-dynamic";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ p?: string }>;
}) {
  const { p } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  let retour = moi?.role === "student" ? "/eleve/offres" : "/parent/offres";
  const { data: paiementLu } = await supabase
    .from("payments")
    .select("id, status, provider, student_id, special")
    .eq("id", p ?? "")
    .eq("parent_id", user.id)
    .in("provider", ["saspay", "saspay_sandbox", "jeko"])
    .maybeSingle();

  let paiement = paiementLu;
  if (paiement && paiement.status === "pending" && paiement.provider !== "jeko") {
    // Le retour navigateur ne prouve rien : on relit l'état réel chez SasPay, côté serveur.
    try {
      paiement = { ...paiement, status: await reconcilierPaiementSasPay(paiement.id) };
    } catch (cause) {
      console.error("[paiement] Vérification au retour impossible", cause instanceof Error ? cause.message : "ERREUR");
    }
  }

  if (!paiement) {
    return (
      <main className="mx-auto max-w-md px-4 py-8 sm:px-6 sm:py-12">
        <p className="mb-4">Paiement introuvable.</p>
        <Link href={retour} className="font-semibold text-emerald-800 underline">Retour aux offres</Link>
      </main>
    );
  }

  if (paiement.special) {
    const { data: commande } = await createAdminClient().from("special_commandes").select("parcours").eq("payment_id", paiement.id).maybeSingle();
    retour = commande?.parcours === "concours" ? "/candidat/abonnements" : "/eleve/special";
    // Payé et activé : l'élève arrive directement sur ses matières.
    if (paiement.status === "success" && paiement.provider !== "saspay_sandbox") redirect(`${retour}?ok=1`);
  }
  let nomBeneficiaire = "";
  if (moi?.role === "parent" && paiement.student_id) {
    const { data: enfant } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", paiement.student_id)
      .eq("parent_id", user.id)
      .maybeSingle();
    nomBeneficiaire = enfant?.full_name ?? "";
    if (enfant) retour = `/parent/offres?enfant=${encodeURIComponent(paiement.student_id)}`;
  }

  return (
    <main className="mx-auto max-w-md px-4 py-8 sm:px-6 sm:py-12">
      {paiement.status === "success" && paiement.provider === "saspay_sandbox" ? (
        <>
          <h1 className="mb-3 text-2xl font-bold text-sky-900">Paiement de test réussi</h1>
          <p className="mb-6">Mode test : aucune somme n’a été débitée et aucun abonnement n’a été activé.</p>
        </>
      ) : paiement.status === "success" ? (
        <>
          <h1 className="mb-3 text-2xl font-bold text-emerald-800">Paiement confirmé ✓</h1>
          <p className="mb-6">{nomBeneficiaire ? `L’abonnement de ${nomBeneficiaire} est activé. Merci !` : "Ton abonnement est activé. Merci !"}</p>
        </>
      ) : paiement.status === "failed" ? (
        <>
          <h1 className="mb-3 text-2xl font-bold text-red-800">Paiement non abouti</h1>
          <p className="mb-6">Le paiement a été annulé ou refusé. Aucun abonnement n’a été activé ; tu peux réessayer depuis les offres.</p>
        </>
      ) : (
        <>
          <Actualiser secondes={12} />
          <h1 className="mb-3 text-2xl font-bold text-amber-900">Paiement en cours de vérification</h1>
          <p className="mb-3">Nous vérifions ton paiement. Cette page s’actualise automatiquement ; garde-la ouverte quelques instants. Si tu as quitté la page de paiement sans payer, tu peux simplement relancer un paiement depuis les offres.</p>
          {paiement.provider === "saspay_sandbox" ? (
            <p className="mb-5 rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm text-sky-950">Mode test : aucun débit réel et aucun abonnement ne sera activé.</p>
          ) : null}
          {paiement.provider === "jeko" ? (
            <p className="mb-5 text-sm text-slate-700">L’abonnement sera mis à jour dès que le paiement sera confirmé.</p>
          ) : null}
        </>
      )}
      <Link href={retour} className="font-semibold text-emerald-800 underline underline-offset-2">
        {paiement.status === "success" ? "Voir mon abonnement" : "Retour aux offres"}
      </Link>
    </main>
  );
}
