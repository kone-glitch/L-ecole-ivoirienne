import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import PageAuth from "../PageAuth";
import { inscrireEleve } from "./actions";
import { lireIdForfait } from "@/lib/abonnements-affichage";
import { lireCode } from "@/lib/parrainage";

const CHAMP = "mt-1 w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3 font-normal";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; plan?: string; ref?: string }>;
}) {
  const { erreur, plan, ref } = await searchParams;
  const planId = lireIdForfait(plan);
  const queryPlan = planId ? `?plan=${planId}` : "";
  const supabase = await createClient();
  const { data: niveaux } = await supabase
    .from("levels")
    .select("id, name")
    .eq("is_open", true)
    .order("position")
    .order("name");

  return (
    <PageAuth
      titre="Ton tuteur t'attend"
      intro="Crée ton compte élève en une minute. Tu pourras le lier à celui de ton parent plus tard, avec ton code famille."
      pied={
        <>
          Déjà inscrit ? <Link href={`/connexion${queryPlan}`} className="font-bold text-vert-ci underline">Se connecter</Link>
          <br />
          Tu es parent ? <Link href={`/inscription${queryPlan}`} className="font-bold text-vert-ci underline">Crée un compte parent</Link>
        </>
      }
    >
      <h2 className="font-display text-xl font-bold leading-tight">Compte élève</h2>
      {erreur ? (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-700">{erreur}</p>
      ) : null}
      {planId ? (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          Le forfait choisi sera conservé pendant la création de ton compte.
        </p>
      ) : null}
      <form action={inscrireEleve} className="mt-4 flex flex-col gap-4">
        {planId ? <input type="hidden" name="plan_id" value={planId} /> : null}
        <label className="block text-sm font-bold">
          Nom complet
          <input name="full_name" required autoComplete="name" className={CHAMP} />
        </label>
        <label className="block text-sm font-bold">
          Ton niveau ou ta série
          <select name="level_id" required defaultValue="" className={CHAMP}>
            <option value="" disabled>Choisir</option>
            {niveaux?.map((n) => (
              <option key={n.id} value={n.id}>{n.name}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-bold">
          Numéro de téléphone
          <input name="phone" required autoComplete="tel" className={CHAMP} />
        </label>
        <label className="block text-sm font-bold">
          Identifiant de connexion
          <input name="username" required autoComplete="username" placeholder="ex : kouame.a" className={CHAMP} />
        </label>
        <label className="block text-sm font-bold">
          Code de parrainage (facultatif)
          <input name="code_parrain" defaultValue={lireCode(ref) ?? ""} maxLength={12} autoCapitalize="characters" spellCheck={false} className={CHAMP} />
        </label>
        <label className="block text-sm font-bold">
          Mot de passe (8 caractères minimum)
          <input name="password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" className={CHAMP} />
        </label>
        <label className="flex items-start gap-3 text-sm leading-relaxed text-slate-700">
          <input name="accord" type="checkbox" required className="mt-1 h-4 w-4 shrink-0" />
          <span>J'ai 18 ans ou plus, ou j'ai l'accord de mes parents pour utiliser cette plateforme.</span>
        </label>
        <button className="btn btn-primaire w-full">Créer mon compte</button>
      </form>
    </PageAuth>
  );
}
