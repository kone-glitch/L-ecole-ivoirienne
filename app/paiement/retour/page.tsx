import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireDemande } from "@/lib/jeko";
import Actualiser from "./Actualiser";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ p?: string }>;
}) {
  const { p } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  const retour = moi?.role === "student" ? "/eleve/offres" : "/parent/offres";

  const { data: paiement } = await supabase
    .from("payments")
    .select("id, status, provider_ref")
    .eq("id", p ?? "")
    .maybeSingle();

  if (!paiement) {
    return (
      <main className="mx-auto max-w-md px-6 py-12">
        <p className="mb-4">Paiement introuvable.</p>
        <Link href={retour} className="text-emerald-700 underline">Retour aux offres</Link>
      </main>
    );
  }

  let statut: string = paiement.status;
  let recu = "";

  // L'état est relu chez Jèko avec l'identifiant enregistré dans notre base
  if (statut === "pending" && paiement.provider_ref) {
    try {
      const demande = await lireDemande(paiement.provider_ref);
      recu = demande.status ?? "";
      if (demande.reference && demande.reference !== paiement.id) {
        recu = "référence inattendue";
      } else if (demande.status === "success") {
        await createAdminClient().rpc("activate_subscription", { p_payment: paiement.id });
        statut = "success";
      } else if (demande.status === "error") {
        await createAdminClient().rpc("fail_payment", { p_payment: paiement.id });
        statut = "failed";
      }
    } catch (e) {
      recu = e instanceof Error ? e.message : "erreur de vérification";
    }
  }

  return (
    <main className="mx-auto max-w-md px-6 py-12">
      {statut === "success" && (
        <>
          <h1 className="mb-3 text-2xl font-bold text-emerald-700">Paiement confirmé ✓</h1>
          <p className="mb-6">Ton abonnement est activé. Merci !</p>
        </>
      )}
      {statut === "failed" && (
        <>
          <h1 className="mb-3 text-2xl font-bold text-red-700">Paiement non abouti</h1>
          <p className="mb-6">Le paiement a échoué ou a été annulé. Tu n'as pas été débité, ou la somme te sera rendue par ton opérateur. Tu peux réessayer.</p>
        </>
      )}
      {statut === "pending" && (
        <>
          <Actualiser />
          <h1 className="mb-3 text-2xl font-bold text-orange-700">Confirmation en cours…</h1>
          <p className="mb-2">
            Nous attendons la confirmation de ton paiement. Cela peut prendre jusqu'à quelques minutes. Cette page se met à jour toute seule : tu peux la laisser ouverte.
          </p>
          {recu && <p className="mb-4 text-xs text-slate-500">État reçu : {recu}</p>}
        </>
      )}
      <Link href={retour} className="font-semibold text-emerald-700 underline">
        {statut === "success" ? "Voir mon abonnement" : "Retour aux offres"}
      </Link>
    </main>
  );
}
