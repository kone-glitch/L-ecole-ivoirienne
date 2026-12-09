import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { payer } from "../actions";

const NOMS: Record<string, string> = { standard: "Standard", premium: "Premium" };
const PERIODES: Record<string, string> = { jour: "1 jour", semaine: "1 semaine", mois: "1 mois", annee: "1 an" };
const prix = (n: number) => new Intl.NumberFormat("fr-FR").format(n) + " FCFA";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; retour?: string }>;
}) {
  const { plan, retour } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const retourSur = retour === "/eleve/offres" ? "/eleve/offres" : "/parent/offres";
  const { data: offre } = await supabase
    .from("plans")
    .select("id, tier, period, price_xof")
    .eq("id", Number(plan))
    .eq("active", true)
    .maybeSingle();

  if (!offre) {
    return (
      <main className="mx-auto max-w-md px-6 py-12">
        <p className="mb-4">Offre introuvable.</p>
        <Link href={retourSur} className="text-emerald-700 underline">Retour aux offres</Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-md px-6 py-12">
      <h1 className="mb-2 text-2xl font-bold">Choisis ton moyen de paiement</h1>
      <p className="mb-6 rounded-lg border bg-white p-4">
        Offre <strong>{NOMS[offre.tier]}</strong> · {PERIODES[offre.period] ?? offre.period}
        <br />
        Montant : <strong>{prix(offre.price_xof)}</strong>
      </p>

      <form action={payer} className="flex flex-col gap-3">
        <input type="hidden" name="plan_id" value={offre.id} />
        <input type="hidden" name="retour" value={retourSur} />
        <button name="methode" value="wave" className="rounded-lg bg-sky-600 p-4 font-semibold text-white hover:bg-sky-700">
          Payer avec Wave
        </button>
        <button name="methode" value="orange" className="rounded-lg bg-orange-500 p-4 font-semibold text-white hover:bg-orange-600">
          Payer avec Orange Money
        </button>
      </form>

      <p className="mt-4 text-xs text-slate-500">
        Tu seras redirigé vers une page de paiement sécurisée. Ton abonnement s'active dès que le paiement est confirmé, ce qui peut prendre quelques minutes.
      </p>
      <Link href={retourSur} className="mt-4 inline-block text-sm text-slate-600 underline">← Annuler</Link>
    </main>
  );
}
