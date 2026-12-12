import Link from "next/link";
import PageAuth from "../PageAuth";
import { demanderReinitialisation } from "./actions";
import { lireIdForfait } from "@/lib/abonnements-affichage";

const CHAMP = "mt-1 w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3 font-normal";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; etat?: string; plan?: string }>;
}) {
  const { erreur, etat, plan } = await searchParams;
  const planId = lireIdForfait(plan);
  const queryPlan = planId ? `?plan=${planId}` : "";

  return (
    <PageAuth
      titre="Mot de passe oublié ?"
      intro="Entre l’adresse email associée à ton compte parent ou élève. Si elle correspond à un compte autorisé, nous t’enverrons un lien pour choisir un nouveau mot de passe."
      pied={
        <>
          <Link href={`/connexion${queryPlan}`} className="font-bold text-vert-ci underline">
            Retour à la connexion
          </Link>
        </>
      }
    >
      <h2 className="font-display text-xl font-bold leading-tight">Réinitialiser le mot de passe</h2>

      {erreur === "email" ? (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">
          Entre une adresse email valide.
        </p>
      ) : null}
      {erreur === "lien" ? (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">
          Ce lien n’est plus valide. Demande-en un nouveau ci-dessous.
        </p>
      ) : null}
      {etat === "envoye" ? (
        <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
          Si cette adresse correspond à un compte autorisé, un lien vient d’être envoyé. Vérifie aussi tes courriers indésirables.
        </p>
      ) : null}

      <form action={demanderReinitialisation} className="mt-4 flex flex-col gap-4">
        {planId ? <input type="hidden" name="plan_id" value={planId} /> : null}
        <label className="block text-sm font-bold">
          Email associé au compte
          <input
            name="email"
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            className={CHAMP}
          />
        </label>
        <button type="submit" className="btn btn-primaire w-full">Envoyer le lien</button>
      </form>

      <aside className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm leading-relaxed text-slate-700">
        Élève sans email de récupération ? Si tu es connecté, ajoute-en un dans Paramètres avant d’en avoir besoin. Si ton compte est lié à un parent, celui-ci peut aussi définir un nouveau mot de passe depuis son espace parent.
      </aside>
    </PageAuth>
  );
}
