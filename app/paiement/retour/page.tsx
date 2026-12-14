import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { confirmerSessionSasPay, type PaiementSasPay } from "@/lib/saspay";
import { lireDemande } from "@/lib/jeko";
import Actualiser from "./Actualiser";

export const dynamic = "force-dynamic";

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
    .select("id, status, provider_ref, provider, student_id, amount_xof")
    .eq("id", p ?? "")
    .eq("parent_id", user.id)
    .in("provider", ["saspay", "saspay_sandbox", "jeko"])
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

  const sandbox = paiement.provider === "saspay_sandbox";
  const ancienJeko = paiement.provider === "jeko";
  let statut = paiement.status;
  let statutTest: "success" | "failed" | "" = "";
  let recu = "";

  if (ancienJeko && statut === "pending" && paiement.provider_ref && !paiement.provider_ref.startsWith("lien:")) {
    try {
      const demande = await lireDemande(paiement.provider_ref);
      recu = demande.status ?? "";
      if (demande.reference && demande.reference !== paiement.id) {
        recu = "Référence inattendue.";
      } else if (demande.status === "success") {
        const admin = createAdminClient();
        const { error: erreurActivation } = paiement.student_id
          ? await admin.rpc("activate_subscription_for_student", { p_payment: paiement.id, p_student: paiement.student_id })
          : await admin.rpc("activate_subscription", { p_payment: paiement.id });
        const { data: paiementActualise, error: erreurLecture } = await admin
          .from("payments")
          .select("status")
          .eq("id", paiement.id)
          .eq("parent_id", user.id)
          .maybeSingle();
        if (!erreurLecture && paiementActualise?.status === "success") statut = "success";
        else recu = erreurActivation || erreurLecture ? "L’activation de l’abonnement doit être réessayée." : "L’activation est en cours.";
      } else if (demande.status === "error") {
        const admin = createAdminClient();
        await admin.rpc("fail_payment", { p_payment: paiement.id });
        const { data: paiementActualise } = await admin.from("payments").select("status").eq("id", paiement.id).eq("parent_id", user.id).maybeSingle();
        if (paiementActualise?.status === "failed") statut = "failed";
      }
    } catch {
      recu = "La vérification de l’ancien paiement Jèko est momentanément indisponible.";
    }
  }

  if (!ancienJeko && statut === "pending" && paiement.provider_ref) {
    try {
      const facture: PaiementSasPay = await confirmerSessionSasPay(paiement.provider_ref, paiement.id);
      if (facture.paymentId !== paiement.id || facture.amount !== paiement.amount_xof || facture.currency !== "XOF") {
        recu = "Les informations de la session ne correspondent pas au paiement attendu.";
      } else if (facture.status === "success") {
        if (sandbox) {
          statutTest = "success";
        } else {
          const admin = createAdminClient();
          const { data: resultat, error } = await admin.rpc("process_saspay_payment_webhook", {
            p_provider_ref: facture.sessionId,
            p_payment_id: paiement.id,
            p_amount_xof: facture.amount,
            p_status: "SUCCESS",
          });
          if (error) {
            recu = "La confirmation est reçue, mais l’activation de l’abonnement doit être réessayée.";
            console.error("[saspay-retour] Activation impossible", error.code);
          } else if (resultat === "processed" || resultat === "already_processed") {
            const { data: paiementActualise } = await admin
              .from("payments")
              .select("status")
              .eq("id", paiement.id)
              .eq("parent_id", user.id)
              .maybeSingle();
            if (paiementActualise?.status === "success") statut = "success";
          }
        }
      } else if (facture.status === "failed") {
        if (sandbox) {
          statutTest = "failed";
        } else {
          const admin = createAdminClient();
          const { data: resultat, error } = await admin.rpc("process_saspay_payment_webhook", {
            p_provider_ref: facture.sessionId,
            p_payment_id: paiement.id,
            p_amount_xof: facture.amount,
            p_status: "FAILED",
          });
          if (error) {
            console.error("[saspay-retour] Mise à jour impossible", error.code);
          } else if (resultat === "processed" || resultat === "already_processed") {
            const { data: paiementActualise } = await admin
              .from("payments")
              .select("status")
              .eq("id", paiement.id)
              .eq("parent_id", user.id)
              .maybeSingle();
            if (paiementActualise?.status === "failed") statut = "failed";
          }
        }
      }
    } catch (error) {
      recu = "La vérification SasPay est momentanément indisponible.";
      console.error("[saspay-retour] Vérification impossible", error instanceof Error ? error.message : "ERREUR");
    }
  }

  return (
    <main className="mx-auto max-w-md px-6 py-12">
      {sandbox && statutTest === "success" && (
        <>
          <h1 className="mb-3 text-2xl font-bold text-sky-800">Test terminé avec succès ✓</h1>
          <p className="mb-6">Le paiement SasPay était simulé : aucune somme n'a été débitée et aucun abonnement n'a été activé.</p>
        </>
      )}
      {sandbox && statutTest === "failed" && (
        <>
          <h1 className="mb-3 text-2xl font-bold text-red-700">Test de paiement refusé</h1>
          <p className="mb-6">Le test SasPay a échoué ou a été annulé. Aucune somme réelle n'a été débitée.</p>
        </>
      )}
      {!sandbox && statut === "success" && (
        <>
          <h1 className="mb-3 text-2xl font-bold text-emerald-700">Paiement confirmé ✓</h1>
          <p className="mb-6">
            {nomBeneficiaire
              ? `L'abonnement de ${nomBeneficiaire} est activé. Merci !`
              : "Ton abonnement est activé. Merci !"}
          </p>
        </>
      )}
      {!sandbox && statut === "failed" && (
        <>
          <h1 className="mb-3 text-2xl font-bold text-red-700">Paiement non abouti</h1>
          <p className="mb-6">Le paiement a échoué ou a été annulé. Tu peux réessayer depuis les offres.</p>
        </>
      )}
      {((sandbox && !statutTest) || (!sandbox && statut === "pending")) && (
        <>
          <Actualiser secondes={20} />
          <h1 className="mb-3 text-2xl font-bold text-orange-700">Confirmation en cours…</h1>
          <p className="mb-2">
            Nous attendons la confirmation de SasPay. Cette page se met à jour toute seule ; laisse-la ouverte quelques instants.
          </p>
          {sandbox ? <p className="mb-3 text-sm text-sky-800">Mode test : aucun débit réel et aucune activation d'abonnement.</p> : null}
          {recu && <p className="mb-4 text-xs text-slate-500">{recu}</p>}
        </>
      )}
      <Link href={retour} className="font-semibold text-emerald-700 underline">
        {!sandbox && statut === "success" ? "Voir mon abonnement" : "Retour aux offres"}
      </Link>
    </main>
  );
}
