import Link from "next/link";
import { redirect } from "next/navigation";
import { calculerDevis } from "@/app/special/actions";
import { soldeDuParrain } from "@/lib/parrainage";
import { modeSasPay, saspayEstConfigure } from "@/lib/saspay";
import { lireChoix } from "@/lib/special-regles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import Payer from "./Payer";
import "../../../concours/concours.css";

export const dynamic = "force-dynamic";

const fcfa = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n)} FCFA`;

/** Juste après l'inscription : les matières payantes choisies, leur total, et le paiement. */
export default async function Page({ searchParams }: { searchParams: Promise<{ choix?: string }> }) {
  const { choix } = await searchParams;
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) redirect("/connexion");
  const tous = lireChoix(choix);
  const lignes = tous.filter((l) => l.formule > 0);
  const modifier = `/eleve/special${tous.length ? `?choix=${choix}` : ""}`;
  const { data: config } = await createAdminClient().from("special_config").select("vente_ouverte").eq("singleton", true).maybeSingle();
  if (!lignes.length || !config?.vente_ouverte) redirect(modifier);
  const demande = { parcours: "scolaire" as const, concoursId: null, lignes };
  const [r, { solde }] = await Promise.all([calculerDevis(demande), soldeDuParrain(user.id)]);
  if (!r.ok) redirect(modifier);
  const { devis } = r;
  const modeTest = modeSasPay() === "sandbox";

  return (
    <main className="concours concours-public">
      <h1>Payer mes matières</h1>
      {modeTest ? <p role="status" className="concours-avis">Mode test : aucune somme réelle ne sera débitée et aucun abonnement ne sera activé.</p> : null}
      <section className="concours-carte">
        <h2>Récapitulatif</h2>
        <ul className="grid gap-1 text-sm">
          {devis.lignes.map((l) => <li key={l.matiere} className="flex justify-between gap-3"><span>{l.nom} · {l.formule}</span><strong className="whitespace-nowrap">{fcfa(l.prix_xof)}</strong></li>)}
          {devis.reduction ? <li className="flex justify-between gap-3"><span>{devis.reduction}</span><strong>−{Number(devis.reduction_pct)} %</strong></li> : null}
        </ul>
        <p className="flex justify-between gap-3 text-lg"><span>Total</span><strong>{fcfa(devis.total_xof)}</strong></p>
        <Payer demande={demande} total={devis.total_xof} solde={solde} ouvert={Boolean(modeSasPay()) && saspayEstConfigure()} />
      </section>
      <p className="concours-aide">Tu paies une seule fois, sans renouvellement automatique. Tes matières s’ouvrent dès que le paiement est confirmé.</p>
      <p className="flex flex-wrap gap-4"><Link href={modifier} className="underline">Modifier mon choix</Link><Link href="/eleve" className="underline">Continuer en Gratuit</Link></p>
    </main>
  );
}
