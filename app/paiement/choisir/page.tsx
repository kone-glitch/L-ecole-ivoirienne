import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { createClient } from "@/lib/supabase/server";
import { payer } from "../actions";
import {
  dureeForfait,
  lireIdForfait,
  NOMS_OFFRES,
  NOMS_PERIODES,
} from "@/lib/abonnements-affichage";

const prix = (n: number) => new Intl.NumberFormat("fr-FR").format(n) + " FCFA";
const METHODES = [
  { id: "wave", nom: "Payer avec Wave", style: "bg-sky-600 text-white hover:bg-sky-700" },
  { id: "orange", nom: "Payer avec Orange Money", style: "bg-orange-500 text-white hover:bg-orange-600" },
  { id: "mtn", nom: "Payer avec MTN Mobile Money", style: "bg-yellow-300 text-slate-950 hover:bg-yellow-400" },
  { id: "moov", nom: "Payer avec Moov Money", style: "bg-blue-700 text-white hover:bg-blue-800" },
  { id: "djamo", nom: "Payer avec Djamo", style: "bg-slate-950 text-white hover:bg-slate-800" },
  {
    id: "carte",
    nom: "Payer par carte bancaire",
    detail: "Visa · Mastercard · GIM-UEMOA",
    style: "border border-slate-300 bg-white text-slate-900 hover:bg-slate-50",
  },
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
        <span className="flex h-9 items-center rounded-md border border-emerald-700 bg-white px-2 text-[10px] font-extrabold leading-none text-emerald-800">GIM</span>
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
    djamo: (
      <span className="flex items-center gap-1.5 font-black tracking-tight text-slate-950">
        <span className="flex size-6 items-center justify-center rounded-full bg-emerald-500 text-sm text-white">d</span>
        <span className="text-sm">djamo</span>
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
    .select("role")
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

  const paiementConfigure = Boolean(
    process.env.JEKO_API_KEY &&
    process.env.JEKO_API_KEY_ID &&
    process.env.JEKO_STORE_ID &&
    process.env.JEKO_WEBHOOK_SECRET &&
    process.env.SITE_URL,
  );

  return (
    <main className="mx-auto max-w-md px-6 py-12">
      <h1 className="mb-2 text-2xl font-bold">Choisis ton moyen de paiement</h1>
      {erreur ? <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">{erreur}</p> : null}
      {!paiementConfigure ? (
        <p role="status" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          Le paiement sécurisé est en cours de configuration. Les moyens de paiement seront activés dès que la notification Jèko sera configurée.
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
        Pour la carte bancaire, le paiement s’ouvre sur la page sécurisée Jèko. Les moyens affichés dépendent de ceux activés pour le magasin.
      </p>

      <form action={payer} className="flex flex-col gap-3">
        <input type="hidden" name="plan_id" value={offre.id} />
        <input type="hidden" name="retour" value={retourSur} />
        <input type="hidden" name="student_id" value={studentId} />
        {METHODES.map((methode) => (
          <button
            key={methode.id}
            name="methode"
            value={methode.id}
            disabled={!paiementConfigure}
            className={`rounded-lg p-4 font-semibold transition-colors ${methode.style}`}
          >
            <span className="flex items-center gap-3 text-left">
              <MarquePaiement id={methode.id} />
              <span>
                <span className="block">{methode.nom}</span>
                {"detail" in methode ? <span className="mt-0.5 block text-xs font-medium opacity-75">{methode.detail}</span> : null}
              </span>
            </span>
          </button>
        ))}
      </form>

      <p className="mt-4 text-xs text-slate-500">
        Tu seras redirigé vers une page de paiement sécurisée. Ton abonnement s'active dès que le paiement est confirmé, ce qui peut prendre quelques minutes.
      </p>
      <Link href={retourSur} className="mt-4 inline-block text-sm text-slate-600 underline">← Annuler</Link>
    </main>
  );
}
