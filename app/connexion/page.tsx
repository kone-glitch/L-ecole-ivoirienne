import Link from "next/link";
import PageAuth from "../PageAuth";
import { seConnecter } from "./actions";
import { lireIdForfait } from "@/lib/abonnements-affichage";

const CHAMP = "mt-1 w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3 font-normal";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; succes?: string; plan?: string; retour?: string }>;
}) {
  const { erreur, succes, plan, retour } = await searchParams;
  const planId = lireIdForfait(plan);
  const queryPlan = planId ? `?plan=${planId}` : "";
  return (
    <PageAuth
      titre={retour === "/parent" ? "Connexion à l’espace parent" : "Content de te revoir"}
      intro="Connecte-toi pour retrouver ton tuteur, tes cours et ton suivi, avec ton numéro de téléphone, ton identifiant ou ton email."
      pied={
        <>
          Pas encore de compte ?{" "}
          <Link href={`/inscription-eleve${queryPlan}`} className="font-bold text-vert-ci underline">Créer un compte élève</Link>{" "}
          ou{" "}
          <Link href={`/inscription${queryPlan}`} className="font-bold text-vert-ci underline">un compte parent</Link>.
        </>
      }
    >
      <h2 className="font-display text-xl font-bold leading-tight">Connexion</h2>
      {retour === "/parent" ? <p className="mt-2 text-sm text-slate-700">Utilise les identifiants de ton compte parent. L’espace élève et l’espace parent ont des comptes distincts.</p> : null}
      {erreur ? (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">{erreur}</p>
      ) : null}
      {succes === "mot-de-passe" ? (
        <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
          Ton mot de passe a été modifié. Connecte-toi avec le nouveau.
        </p>
      ) : null}
      {planId ? (
        <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          Après connexion, tu retrouveras le forfait choisi et pourras sélectionner l’enfant qui le recevra.
        </p>
      ) : null}
      <form action={seConnecter} className="mt-4 flex flex-col gap-4">
        {planId ? <input type="hidden" name="plan_id" value={planId} /> : null}
        {retour ? <input type="hidden" name="retour" value={retour} /> : null}
        <label className="block text-sm font-bold">
          Numéro de téléphone, identifiant ou email
          <input name="identifiant" required autoComplete="username" placeholder="07 00 00 00 00" className={CHAMP} />
        </label>
        <label className="block text-sm font-bold">
          Mot de passe
          <input name="password" type="password" required autoComplete="current-password" className={CHAMP} />
        </label>
        <div className="-mt-2 text-right text-sm">
          <Link href={`/mot-de-passe-oublie${queryPlan}`} className="font-bold text-vert-ci underline">
            Mot de passe oublié ?
          </Link>
        </div>
        <button className="btn btn-primaire w-full">Se connecter</button>
      </form>
    </PageAuth>
  );
}
