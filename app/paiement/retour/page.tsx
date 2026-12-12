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
  let retour = moi?.role === "student" ? "/eleve/offres" : "/parent/offres";

  const { data: paiement } = await supabase
    .from("payments")
    .select("id, status, provider_ref, provider, student_id")
    .eq("id", p ?? "")
    .eq("parent_id", user.id)
    .eq("provider", "jeko")
    .maybeSingle();

  if (!paiement) {
    return (
      <main className="mx-auto max-w-md px-6 py-12">
        <p className="mb-4">Paiement introuvable.</p>
        <Link href={retour} className="text-emerald-700 underline">Retour aux offres</Link>
      </main>
    );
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

  let statut: string = paiement.status;
  let recu = "";
  let prochainDelai = paiement.provider_ref?.startsWith("lien:") ? 10 : 60;

  // L'état est relu chez Jèko avec l'identifiant enregistré dans notre base
  if (
    statut === "pending" &&
    paiement.provider_ref &&
    !paiement.provider_ref.startsWith("lien:")
  ) {
    try {
      const demande = await lireDemande(paiement.provider_ref);
      recu = demande.status ?? "";
      prochainDelai = demande.retryAfterSeconds ?? 60;
      if (demande.reference && demande.reference !== paiement.id) {
        recu = "référence inattendue";
      } else if (demande.status === "success") {
        const admin = createAdminClient();
        const { error: erreurActivation } = paiement.student_id
          ? await admin.rpc("activate_subscription_for_student", {
              p_payment: paiement.id,
              p_student: paiement.student_id,
            })
          : await admin.rpc("activate_subscription", { p_payment: paiement.id });
        const { data: paiementActualise, error: erreurLecture } = await admin
          .from("payments")
          .select("status")
          .eq("id", paiement.id)
          .eq("parent_id", user.id)
          .maybeSingle();

        if (!erreurLecture && paiementActualise?.status === "success") {
          statut = "success";
        } else {
          recu = erreurActivation || erreurLecture
            ? "La confirmation est reçue, mais l’activation n’est pas encore validée. Réessaie dans un instant."
            : "Le paiement est confirmé, l’activation est en cours. Réessaie dans un instant.";
        }
      } else if (demande.status === "error") {
        const admin = createAdminClient();
        await admin.rpc("fail_payment", { p_payment: paiement.id });
        const { data: paiementActualise } = await admin
          .from("payments")
          .select("status")
          .eq("id", paiement.id)
          .eq("parent_id", user.id)
          .maybeSingle();
        if (paiementActualise?.status === "failed") statut = "failed";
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
          <p className="mb-6">
            {nomBeneficiaire
              ? `L'abonnement de ${nomBeneficiaire} est activé. Merci !`
              : "Ton abonnement est activé. Merci !"}
          </p>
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
          <Actualiser secondes={prochainDelai} />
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
