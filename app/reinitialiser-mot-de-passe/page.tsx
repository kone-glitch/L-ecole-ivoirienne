import { redirect } from "next/navigation";
import Link from "next/link";
import PageAuth from "../PageAuth";
import { createClient } from "@/lib/supabase/server";
import { lireIdForfait } from "@/lib/abonnements-affichage";
import { sessionDeRecuperation } from "@/lib/session-recente";
import { definirNouveauMotDePasse } from "./actions";

const CHAMP = "mt-1 w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3 font-normal";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; plan?: string }>;
}) {
  const { erreur, plan } = await searchParams;
  const planId = lireIdForfait(plan);
  const queryPlan = planId ? `?plan=${planId}` : "";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: { session } } = await supabase.auth.getSession();
  if (!user || !sessionDeRecuperation(session?.access_token)) {
    redirect(`/mot-de-passe-oublie?erreur=lien${planId ? `&plan=${planId}` : ""}`);
  }

  return (
    <PageAuth
      titre="Choisis un nouveau mot de passe"
      intro="Crée un mot de passe que tu n’utilises pas ailleurs. Il doit contenir au moins 8 caractères."
      pied={
        <Link href={`/connexion${queryPlan}`} className="font-bold text-vert-ci underline">
          Retour à la connexion
        </Link>
      }
    >
      <h2 className="font-display text-xl font-bold leading-tight">Nouveau mot de passe</h2>
      {erreur === "longueur" ? (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">
          Le mot de passe doit contenir entre 8 et 72 caractères.
        </p>
      ) : null}
      {erreur === "confirmation" ? (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">
          Les deux mots de passe ne correspondent pas.
        </p>
      ) : null}
      {erreur === "mise-a-jour" ? (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">
          Le mot de passe n’a pas pu être modifié. Demande un nouveau lien et réessaie.
        </p>
      ) : null}

      <form action={definirNouveauMotDePasse} className="mt-4 flex flex-col gap-4">
        {planId ? <input type="hidden" name="plan_id" value={planId} /> : null}
        <label className="block text-sm font-bold">
          Nouveau mot de passe
          <input name="password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" className={CHAMP} />
        </label>
        <label className="block text-sm font-bold">
          Confirme le mot de passe
          <input name="confirmation" type="password" required minLength={8} maxLength={72} autoComplete="new-password" className={CHAMP} />
        </label>
        <button type="submit" className="btn btn-primaire w-full">Enregistrer le nouveau mot de passe</button>
      </form>
    </PageAuth>
  );
}
