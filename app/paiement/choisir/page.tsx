import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  lireMoyensPaiementSasPay,
  modeSasPay,
  saspayEstConfigure,
} from "@/lib/saspay";
import {
  dureeForfait,
  lireIdForfait,
  NOMS_OFFRES,
  NOMS_PERIODES,
} from "@/lib/abonnements-affichage";
import LiensLegaux from "../../LiensLegaux";
import PaymentChooser from "./PaymentChooser";
import { prixPourPayeur, soldeDuParrain } from "@/lib/parrainage";
import { PAYS_SASPAY } from "@/lib/pays-paiement";

const prix = (n: number) => new Intl.NumberFormat("fr-FR").format(n) + " FCFA";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; erreur?: string; student_id?: string }>;
}) {
  const { plan, erreur, student_id: studentIdParam } = await searchParams;
  const planId = lireIdForfait(plan);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(planId ? `/connexion?plan=${planId}` : "/connexion");

  const { data: profil } = await supabase
    .from("profiles")
    .select("role, full_name")
    .eq("id", user.id)
    .maybeSingle();
  let studentId: string;
  let nomEnfant = "";
  let retour = "/eleve/offres";
  if (profil?.role === "parent") {
    if (!studentIdParam) redirect(planId ? `/parent/offres?plan=${planId}` : "/parent/offres");
    const { data: enfant } = await supabase
      .from("profiles")
      .select("id, full_name")
      .eq("id", studentIdParam)
      .eq("parent_id", user.id)
      .eq("role", "student")
      .maybeSingle();
    if (!enfant) redirect("/parent/offres?erreur=Choisis%20un%20enfant%20li%C3%A9%20%C3%A0%20ton%20compte.");
    studentId = enfant.id;
    nomEnfant = enfant.full_name;
    retour = `/parent/offres?enfant=${encodeURIComponent(enfant.id)}`;
  } else if (profil?.role === "student") {
    studentId = user.id;
  } else {
    redirect("/connexion");
  }

  if (!planId) {
    return (
      <main className="mx-auto max-w-xl px-6 py-12">
        <p className="mb-4">Choisis d’abord un forfait Standard ou Premium.</p>
        <div className="flex flex-wrap gap-3">
          <Link href="/offres/standard" className="btn btn-standard">Tarifs Standard</Link>
          <Link href="/offres/premium" className="btn btn-premium">Tarifs Premium</Link>
        </div>
      </main>
    );
  }

  const { data: offre } = await supabase
    .from("plans")
    .select("id, tier, period, price_xof, duration_days")
    .eq("id", planId)
    .eq("active", true)
    .in("tier", ["standard", "premium"])
    .maybeSingle();
  if (!offre) {
    return (
      <main className="mx-auto max-w-md px-6 py-12">
        <p className="mb-4">Offre introuvable.</p>
        <Link href="/" className="text-emerald-700 underline">Retour à l’accueil</Link>
      </main>
    );
  }

  // Même calcul que lors du paiement : le montant affiché est celui facturé
  const { prix: montant, reductionPct } = await prixPourPayeur(offre.price_xof, offre.tier, user.id, studentId);

  const { solde } = await soldeDuParrain(user.id);
  const configure = saspayEstConfigure();
  let moyensParPays = PAYS_SASPAY.map((pays) => ({ ...pays, moyens: [] as string[] }));
  if (configure) {
    moyensParPays = await Promise.all(PAYS_SASPAY.map(async (pays) => {
      try {
        const moyens = [...new Set((await lireMoyensPaiementSasPay(pays.code)).map((moyen) => moyen.nom))];
        return { ...pays, moyens };
      } catch (cause) {
        console.error("[paiement] Lecture des moyens disponibles impossible", pays.code, cause instanceof Error ? cause.message : "ERREUR");
        return { ...pays, moyens: [] };
      }
    }));
  }
  const modeTest = modeSasPay() === "sandbox";

  return (
    <main className="mx-auto max-w-md px-4 py-7 sm:px-6 sm:py-12">
      <h1 className="mb-2 text-2xl font-bold">Récapitulatif avant paiement</h1>
      {erreur ? <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-red-900">{erreur}</p> : null}
      {modeTest ? (
        <p role="status" className="mb-4 rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm text-sky-950">
          Mode test : aucune somme réelle ne sera débitée et aucun abonnement ne sera activé.
        </p>
      ) : null}
      <section aria-label="Détail de l’offre" className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        {nomEnfant ? <p className="mb-2 text-sm text-slate-800">Enfant bénéficiaire : <strong>{nomEnfant}</strong></p> : null}
        <p className="text-sm text-slate-800">Offre <strong>{NOMS_OFFRES[offre.tier] ?? offre.tier}</strong></p>
        <p className="text-sm text-slate-800">Durée : <strong>{dureeForfait(offre.duration_days)}</strong> · {NOMS_PERIODES[offre.period] ?? offre.period}</p>
        {reductionPct > 0 && montant < offre.price_xof ? (
          <>
            <p className="mt-2 text-sm text-slate-700">
              Prix normal : <s>{prix(offre.price_xof)}</s>
            </p>
            <p className="text-sm font-semibold text-emerald-800">Réduction invitation : −{reductionPct} %</p>
            <p className="mt-1 text-lg text-slate-950">Montant : <strong>{prix(montant)}</strong></p>
          </>
        ) : (
          <p className="mt-2 text-lg text-slate-950">Montant : <strong>{prix(montant)}</strong></p>
        )}
      </section>

      <PaymentChooser
        planId={offre.id}
        studentId={studentId}
        moyensParPays={moyensParPays}
        configure={configure}
        montant={montant}
        solde={solde}
      />

      <p className="mt-4 text-xs text-slate-700">
        Le paiement se fait sur une page de paiement sécurisée. L’abonnement s’active dès que le paiement est confirmé. Tu paies une seule fois, sans renouvellement automatique.
      </p>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs font-semibold text-slate-700 underline"><LiensLegaux /></p>
      <Link href={retour} className="mt-4 inline-block min-h-12 py-3 text-sm font-semibold text-slate-800 underline underline-offset-2">← Annuler</Link>
    </main>
  );
}
