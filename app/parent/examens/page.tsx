import Link from "next/link";
import { dateLisible } from "@/lib/examens";
import { examenCheckoutDisponible, fournisseurExamen } from "@/lib/paiement-examens";
import { createAdminClient } from "@/lib/supabase/admin";
import { accesExamensParent } from "./acces";
import { payerExamenEnfant } from "./actions";

export const dynamic = "force-dynamic";

type Epreuve = { examen: string; titre: string; ouvre: string; ferme: string; etat: "confirme" | "mon_paiement" | "en_cours" | "a_regler"; montant: number; paiements_ouverts: boolean; paiements_fin: string };

export default async function Page({ searchParams }: { searchParams: Promise<{ enfant?: string; paiement?: string }> }) {
  const [{ enfant, paiement }, { supabase, user }] = await Promise.all([searchParams, accesExamensParent()]);
  const { data: enfants, error: erreurEnfants } = await supabase.from("profiles")
    .select("id, full_name").eq("parent_id", user.id).eq("role", "student").order("full_name").order("id");
  const choisi = enfants?.find((e) => e.id === enfant) ?? (enfant ? undefined : enfants?.[0]);
  const { data, error } = choisi ? await createAdminClient().rpc("examens_achetables_parent_v2", {
    p_parent: user.id, p_eleve: choisi.id, p_fournisseur: fournisseurExamen(),
  }) : { data: [], error: null };
  const epreuves = (data ?? []) as Epreuve[];

  return <main className="mx-auto max-w-3xl">
    <header className="parent-page-heading">
      <div>
        <h1 className="text-2xl font-bold">Grands examens</h1>
        <p>Inscrivez votre enfant à un grand examen au tarif affiché.</p>
      </div>
      <Link className="parent-button parent-button-secondary" href={choisi ? `/parent/offres?enfant=${choisi.id}` : "/parent/offres"}>
        Gérer l’abonnement
      </Link>
    </header>
    <p className="mb-4">Ce paiement ne renouvelle pas un abonnement. Les devoirs et examens blancs n’ont pas de paiement à l’unité.</p>
    {!!enfants?.length && <nav className="suivi-enfants" aria-label="Choisir un enfant">
      {enfants.map((e) => <Link key={e.id} href={`/parent/examens?enfant=${e.id}`} aria-current={e.id === choisi?.id ? "page" : undefined}>{e.full_name}</Link>)}
    </nav>}
    {paiement === "email" ? <p role="alert" className="my-4">Vérifiez l’adresse e-mail de votre compte pour recevoir le justificatif.</p> : null}
    {paiement === "indisponible" ? <p role="alert" className="my-4">Le paiement n’a pas pu démarrer. Vérifiez le montant et les horaires. Si un règlement est déjà en cours, ne payez pas une seconde fois.</p> : null}
    {erreurEnfants || error ? <p role="alert">Impossible de charger les examens pour le moment.</p>
      : !choisi ? <p>{enfants?.length ? "Sélectionnez l’un de vos enfants." : "Aucun enfant n’est lié à ce compte."}</p>
      : !epreuves.length ? <p>Aucun grand examen à régler pour le moment pour {choisi.full_name}.</p>
      : <ul className="grid gap-3" aria-label={`Grands examens pour ${choisi.full_name}`}>
        {epreuves.map((e) => <li key={e.examen} className="rounded-2xl border bg-white p-4">
          <h2 className="font-semibold">{e.titre}</h2>
          <p>Ouverture : {dateLisible(e.ouvre)} · fermeture : {dateLisible(e.ferme)}.</p>
          {e.etat === "confirme" ? <p role="status">Inscription confirmée. Le sujet s’ouvre à l’heure prévue dans le compte de l’enfant.</p>
            : e.etat === "en_cours" ? <p role="status">Un règlement est en cours pour cette épreuve. Ne payez pas une seconde fois.</p>
            : !e.paiements_ouverts && e.etat !== "mon_paiement" ? <p>Inscriptions en pause ou en dehors de la plage prévue. Clôture : {dateLisible(e.paiements_fin)}.</p>
            : !examenCheckoutDisponible(e.montant) ? <p>Le paiement à l’unité n’est pas disponible pour le moment.</p>
            : <form action={payerExamenEnfant} className="mt-3">
              <input type="hidden" name="enfant" value={choisi.id} />
              <input type="hidden" name="examen" value={e.examen} />
              <input type="hidden" name="tarifAffiche" value={e.montant} />
              <p>Épreuve à rendre avant {dateLisible(e.ferme)} pour tous les élèves.</p>
              <button className="parent-button parent-button-primary">
                {e.etat === "mon_paiement" ? (e.paiements_ouverts ? `Retrouver mon règlement de ${e.montant} FCFA` : "Vérifier mon règlement") : `Régler ${e.montant} FCFA`}
              </button>
            </form>}
        </li>)}
      </ul>}
  </main>;
}
