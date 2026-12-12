import Link from "next/link";
import PageAuth from "../PageAuth";
import { inscrireParent } from "./actions";
import { lireIdForfait } from "@/lib/abonnements-affichage";

const CHAMP = "mt-1 w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3 font-normal";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; plan?: string }>;
}) {
  const { erreur, plan } = await searchParams;
  const planId = lireIdForfait(plan);
  const queryPlan = planId ? `?plan=${planId}` : "";
  return (
    <PageAuth
      titre="Suis le travail de ton enfant"
      intro="Crée ton compte parent pour ajouter tes enfants, suivre leur activité et choisir l'abonnement qui leur convient."
      pied={
        <>
          Déjà inscrit ? <Link href={`/connexion${queryPlan}`} className="font-bold text-vert-ci underline">Se connecter</Link>
          <br />
          Tu es élève ? <Link href={`/inscription-eleve${queryPlan}`} className="font-bold text-vert-ci underline">Crée ton compte élève</Link>
        </>
      }
    >
      <h2 className="font-display text-xl font-bold leading-tight">Compte parent</h2>
      {erreur ? (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">{erreur}</p>
      ) : null}
      {planId ? (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          Le forfait choisi sera conservé pendant la création de ton compte.
        </p>
      ) : null}
      <form action={inscrireParent} className="mt-4 flex flex-col gap-4">
        {planId ? <input type="hidden" name="plan_id" value={planId} /> : null}
        <label className="block text-sm font-bold">
          Nom complet
          <input name="full_name" required autoComplete="name" className={CHAMP} />
        </label>
        <label className="block text-sm font-bold">
          Téléphone
          <input name="phone" required autoComplete="tel" placeholder="07 00 00 00 00" className={CHAMP} />
        </label>
        <label className="block text-sm font-bold">
          Email
          <input name="email" type="email" required autoComplete="email" className={CHAMP} />
        </label>
        <label className="block text-sm font-bold">
          Mot de passe (8 caractères minimum)
          <input name="password" type="password" required minLength={8} autoComplete="new-password" className={CHAMP} />
        </label>
        <button className="btn btn-primaire w-full">Créer mon compte</button>
      </form>
    </PageAuth>
  );
}
