import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import PageAuth from "../PageAuth";
import { CaseConditions } from "../LiensLegaux";
import { createAdminClient } from "@/lib/supabase/admin";
import type { TarifClasse } from "@/lib/special-total";
import ChoixParcours from "./ChoixParcours";
import { inscrireEleve } from "./actions";
import { lireIdForfait } from "@/lib/abonnements-affichage";
import { lireCode } from "@/lib/parrainage";
import { filtrerMatieresClasse } from "@/lib/regles-matieres-classe";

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
  const admin = createAdminClient();
  const jour = new Date().toISOString().slice(0, 10);
  const [{ data: niveaux }, { data: matieres }, { data: liens }, { data: baremes }, { data: tarifs }, { data: config }] = await Promise.all([
    supabase.from("levels").select("id, name, code").eq("is_open", true).order("position").order("name"),
    supabase.from("subjects").select("id, name, slug").order("name"),
    admin.from("level_subjects").select("level_id, subject_id"),
    admin.from("special_reductions").select("nom, pct, min_matieres, parcours, debut, fin").eq("active", true),
    planId ? Promise.resolve({ data: [] }) : admin.rpc("special_tarifs_classe_apercu"),
    admin.from("special_config").select("vente_ouverte").eq("singleton", true).maybeSingle(),
  ]);
  // Sans prix réglé dans l'administration, la liste est vide et aucun montant ne s'affiche.
  const classes = (niveaux ?? []).map((n) => ({
      ...n,
      matieres: filtrerMatieresClasse(n, matieres, liens).map((m) => m.id),
      tarifs: ((tarifs ?? []) as (TarifClasse & { level_id: number })[]).filter((t) => t.level_id === n.id),
    }));
  const reductions = (baremes ?? [])
    .filter((r) => (!r.parcours || r.parcours === "scolaire") && (!r.debut || r.debut <= jour) && (!r.fin || r.fin >= jour))
    .map((r) => ({ nom: r.nom, pct: Number(r.pct), min_matieres: r.min_matieres }));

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
          Date de naissance
          <input name="birth_date" type="date" required autoComplete="bday" className={CHAMP} />
          <span className="mt-1 block text-xs font-normal text-slate-600">
            Elle sert à proposer les modèles adaptés à ton âge. Elle reste protégée côté serveur.
          </span>
        </label>
        <ChoixParcours classes={classes} matieres={matieres ?? []} reductions={reductions} general={Boolean(planId)}
          venteOuverte={Boolean(config?.vente_ouverte)} />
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
        <CaseConditions />
        <button className="btn btn-primaire w-full">Créer mon compte</button>
      </form>
    </PageAuth>
  );
}
