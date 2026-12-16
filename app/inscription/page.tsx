import Link from "next/link";
import PageAuth from "../PageAuth";
import { CaseConditions } from "../LiensLegaux";
import { inscrireParent } from "./actions";
import { lireIdForfait } from "@/lib/abonnements-affichage";
import { lireCode } from "@/lib/parrainage";

const CHAMP = "mt-1 w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3 font-normal";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; plan?: string; succes?: string; ref?: string }>;
}) {
  const { erreur, plan, succes, ref } = await searchParams;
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
      {succes === "confirmation" ? (
        <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
          Ton compte est créé. Confirme ton adresse avec le lien reçu par email avant de te connecter. Pense à vérifier les courriers indésirables.
          {" "}<Link href={`/connexion${queryPlan}`} className="font-bold underline">Aller à la connexion</Link>
        </p>
      ) : null}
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
          Code de parrainage (facultatif)
          <input name="code_parrain" defaultValue={lireCode(ref) ?? ""} maxLength={12} autoCapitalize="characters" spellCheck={false} className={CHAMP} />
        </label>
        <label className="block text-sm font-bold">
          Mot de passe (8 caractères minimum)
          <input name="password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" className={CHAMP} />
        </label>
        <CaseConditions />
        <button className="btn btn-primaire w-full">Créer mon compte</button>
      </form>
    </PageAuth>
  );
}
