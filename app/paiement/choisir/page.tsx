import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { createClient } from "@/lib/supabase/server";
import { modeSasPay, saspayEstConfigure, variablesSasPayManquantes } from "@/lib/saspay";
import { payer } from "../actions";
import {
  dureeForfait,
  lireIdForfait,
  NOMS_OFFRES,
  NOMS_PERIODES,
} from "@/lib/abonnements-affichage";

const prix = (n: number) => new Intl.NumberFormat("fr-FR").format(n) + " FCFA";
const MOYENS = [
  { id: "wave", nom: "Wave" },
  { id: "orange", nom: "Orange Money" },
  { id: "mtn", nom: "MTN MoMo" },
  { id: "moov", nom: "Moov Money" },
  { id: "carte", nom: "Carte Visa / Mastercard", detail: "USD sur le canal carte" },
];

function MarquePaiement({ id }: { id: string }) {
  const tuile = "flex h-11 min-w-[76px] shrink-0 items-center justify-center rounded-lg border border-black/10 bg-white px-2.5 shadow-sm";

  if (id === "carte") {
    return (
      <span className="flex shrink-0 items-center gap-2" aria-hidden="true">
        <span className="flex h-9 items-center rounded-md border border-slate-200 bg-white px-2 text-sm font-black italic tracking-tight text-blue-800">VISA</span>
        <span className="flex h-9 items-center rounded-md border border-slate-200 bg-white px-2">
          <span className="flex -space-x-2">
            <span className="size-6 rounded-full bg-red-500" />
            <span className="size-6 rounded-full bg-amber-400/95" />
          </span>
        </span>
      </span>
    );
  }

  const marques: Record<string, ReactNode> = {
    wave: (
      <span className="flex items-center gap-1.5 font-black tracking-tight text-sky-700">
        <svg viewBox="0 0 24 24" className="size-6" fill="none" aria-hidden="true">
          <path d="M4 8c2.4-2.4 5.6-2.4 8 0s5.6 2.4 8 0M4 12c2.4-2.4 5.6-2.4 8 0s5.6 2.4 8 0M4 16c2.4-2.4 5.6-2.4 8 0s5.6 2.4 8 0" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
        <span className="text-sm">wave</span>
      </span>
    ),
    orange: (
      <span className="flex items-center gap-1.5 font-black text-orange-600">
        <span className="flex size-6 items-center justify-center rounded-full border-[3px] border-orange-500 text-[10px]">O</span>
        <span className="text-[10px] leading-[10px]">orange<br />money</span>
      </span>
    ),
    mtn: (
      <span className="flex h-8 min-w-[58px] items-center justify-center rounded-xl bg-yellow-300 px-2 font-black italic tracking-tight text-slate-950">
        MTN
      </span>
    ),
    moov: (
      <span className="flex items-center gap-1.5 font-black tracking-tight text-blue-700">
        <svg viewBox="0 0 24 24" className="size-6" fill="none" aria-hidden="true">
          <circle cx="6" cy="7" r="3" fill="currentColor" />
          <circle cx="18" cy="17" r="3" fill="currentColor" />
          <path d="M8.5 8.5 15.5 15.5M15.5 8.5 8.5 15.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
        <span className="text-sm">moov</span>
      </span>
    ),
  };
  return (
    <span aria-hidden="true" className={tuile}>
      {marques[id] ?? <span className="text-sm font-black text-slate-900">{id}</span>}
    </span>
  );
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; retour?: string; erreur?: string; student_id?: string }>;
}) {
  const { plan, erreur, student_id: studentIdParam } = await searchParams;
  const planId = lireIdForfait(plan);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(planId ? `/connexion?plan=${planId}` : "/connexion");

  const { data: profil } = await supabase
    .from("profiles")
    .select("role, full_name")
    .eq("id", user.id)
    .maybeSingle();
  let studentId: string;
  let nomEnfant = "";
  let retourSur: string;
  if (profil?.role === "parent") {
    if (!studentIdParam) redirect(planId ? `/parent/offres?plan=${planId}` : "/parent/offres");
    const { data: enfant } = await supabase
      .from("profiles")
      .select("id, full_name")
      .eq("id", studentIdParam ?? "")
      .eq("parent_id", user.id)
      .eq("role", "student")
      .maybeSingle();
    if (!enfant) redirect("/parent/offres?erreur=Choisis%20un%20enfant%20li%C3%A9%20%C3%A0%20ton%20compte.");
    studentId = enfant.id;
    nomEnfant = enfant.full_name;
    retourSur = `/parent/offres?enfant=${encodeURIComponent(enfant.id)}`;
  } else if (profil?.role === "student") {
    studentId = user.id;
    retourSur = "/eleve/offres";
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

  const paiementConfigure = saspayEstConfigure();
  const modePaiement = modeSasPay();
  const configurationManquante = variablesSasPayManquantes();
  const morceauxNom = (profil?.full_name ?? "").trim().split(/\s+/).filter(Boolean);

  return (
    <main className="mx-auto max-w-md px-6 py-12">
      <h1 className="mb-2 text-2xl font-bold">Récapitulatif avant paiement</h1>
      {erreur ? <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">{erreur}</p> : null}
      {!paiementConfigure ? (
        <p role="status" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          Paiement désactivé : dans Vercel → Settings → Environment Variables, configure {configurationManquante.join(", ") || "les réglages SasPay"}, puis redéploie le site. Ne partage pas les clés dans le chat.
        </p>
      ) : null}
      {paiementConfigure && modePaiement === "sandbox" ? (
        <p role="status" className="mb-4 rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm text-sky-950">
          Mode test : aucune somme réelle ne sera débitée et aucun abonnement ne sera activé.
        </p>
      ) : null}
      <p className="mb-6 rounded-lg border bg-white p-4">
        {nomEnfant ? <>Pour le compte de <strong>{nomEnfant}</strong><br /></> : null}
        Offre <strong>{NOMS_OFFRES[offre.tier] ?? offre.tier}</strong> · {NOMS_PERIODES[offre.period] ?? offre.period}
        <br />
        Durée : <strong>{dureeForfait(offre.duration_days)}</strong>
        <br />
        Montant : <strong>{prix(offre.price_xof)}</strong>
      </p>

      <p className="mb-4 text-sm text-slate-600">
        Le checkout sécurisé SasPay affichera les moyens réellement disponibles pour cette transaction. Les logos ci-dessous sont indicatifs ; choisis ton moyen de paiement sur la page SasPay.
      </p>

      <form action={payer} className="flex flex-col gap-3">
        <input type="hidden" name="plan_id" value={offre.id} />
        <input type="hidden" name="retour" value={retourSur} />
        <input type="hidden" name="student_id" value={studentId} />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold text-slate-800">
            Prénom <span className="font-normal text-slate-500">(facultatif)</span>
            <input
              name="first_name"
              autoComplete="given-name"
              defaultValue={morceauxNom[0] ?? ""}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-3 font-normal outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
            />
          </label>
          <label className="text-sm font-semibold text-slate-800">
            Nom <span className="font-normal text-slate-500">(facultatif)</span>
            <input
              name="last_name"
              autoComplete="family-name"
              defaultValue={morceauxNom.slice(1).join(" ")}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-3 font-normal outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
            />
          </label>
        </div>
        <div role="list" aria-label="Réseaux de paiement indicatifs" className="grid grid-cols-2 gap-3">
          {MOYENS.map((moyen) => (
            <div role="listitem" key={moyen.id} className="flex min-h-24 flex-col items-start justify-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
              <MarquePaiement id={moyen.id} />
              <span className="text-xs font-semibold text-slate-800">{moyen.nom}</span>
              {"detail" in moyen ? <span className="text-[11px] text-amber-800">{moyen.detail}</span> : null}
            </div>
          ))}
        </div>
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
          Djamo n’est pas listé comme canal séparé dans le catalogue SasPay. Une carte Djamo Visa pourrait passer par le canal carte si elle est acceptée; la documentation annonce ce canal en USD, donc vérifie le montant affiché avant de payer.
        </p>
        <button
          type="submit"
          disabled={!paiementConfigure}
          className="rounded-xl bg-emerald-700 px-5 py-4 text-center font-bold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Continuer vers le paiement sécurisé SasPay
        </button>
      </form>

      <p className="mt-4 text-xs text-slate-500">
        SasPay est une couche technique reliant votre paiement à des prestataires tiers. L'abonnement s'active uniquement après vérification du statut de la transaction côté serveur.
      </p>
      <Link href={retourSur} className="mt-4 inline-block text-sm text-slate-600 underline">← Annuler</Link>
    </main>
  );
}
