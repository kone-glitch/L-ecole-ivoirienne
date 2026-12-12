import Link from "next/link";
import { redirect } from "next/navigation";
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
  if (id === "carte") {
    return (
      <span className="flex shrink-0 items-center gap-1.5" aria-hidden="true">
        <span className="rounded bg-white px-1.5 py-1 text-xs font-black italic text-blue-800">VISA</span>
        <span className="flex -space-x-2">
          <span className="size-5 rounded-full bg-red-500" />
          <span className="size-5 rounded-full bg-amber-400/90" />
        </span>
        <span className="rounded border border-emerald-700 px-1 py-1 text-[9px] font-extrabold leading-none text-emerald-800">GIM</span>
      </span>
    );
  }

  const marques: Record<string, { nom: string; style: string }> = {
    wave: { nom: "wave", style: "bg-white text-sky-700" },
    orange: { nom: "OM", style: "bg-white text-orange-600" },
    mtn: { nom: "MTN", style: "bg-slate-950 text-yellow-300" },
    moov: { nom: "moov", style: "bg-white text-blue-700" },
    djamo: { nom: "djamo", style: "bg-white text-slate-950" },
  };
  const marque = marques[id] ?? { nom: id, style: "bg-white text-slate-900" };
  return (
    <span
      aria-hidden="true"
      className={`flex h-8 min-w-14 shrink-0 items-center justify-center rounded-md px-2 text-xs font-black tracking-tight ${marque.style}`}
    >
      {marque.nom}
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
