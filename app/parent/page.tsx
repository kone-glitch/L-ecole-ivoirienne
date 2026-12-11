import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { etatAbonnement } from "@/lib/abonnement";
import BandeauAbonnement from "../BandeauAbonnement";
import AvisDashboardSummary from "../AvisDashboardSummary";
import { ajouterEnfant, lierEnfant } from "./actions";

const NOMS: Record<string, string> = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };
const date = (d: string) =>
  new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const heure = (d: string) =>
  new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const CHAMP = "mt-1 w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3 font-normal";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; ok?: string }>;
}) {
  const { erreur, ok } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase
    .from("profiles")
    .select("full_name, role")
    .eq("id", user.id)
    .single();
  if (moi?.role === "student") redirect("/eleve");

  const { data: enfants } = await supabase
    .from("profiles")
    .select("id, full_name, level_id")
    .eq("parent_id", user.id);
  const { data: niveaux } = await supabase
    .from("levels")
    .select("id, name")
    .in("exam", ["BEPC", "BAC"])
    .order("name");

  const ids = (enfants ?? []).map((e) => e.id);
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const { data: usage } = ids.length
    ? await supabase
        .from("usage_daily")
        .select("student_id, ai_questions")
        .in("student_id", ids)
        .eq("day", aujourdhui)
    : { data: [] };
  const { data: convs } = ids.length
    ? await supabase
        .from("conversations")
        .select("student_id, created_at")
        .in("student_id", ids)
        .order("created_at", { ascending: false })
        .limit(100)
    : { data: [] };

  const etat = await etatAbonnement(user.id);
  const nomNiveau = (id: number | null) => niveaux?.find((n) => n.id === id)?.name ?? "Niveau non défini";
  const prenom = (moi?.full_name ?? "").split(" ")[0];

  return (
    <main className="mx-auto max-w-5xl">
      <AvisDashboardSummary />
      <BandeauAbonnement userId={user.id} role="parent" />
      {erreur ? <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-red-700">{erreur}</p> : null}
      {ok ? <p className="mb-4 rounded-xl bg-emerald-50 p-3 text-emerald-700">{ok}</p> : null}

      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-extrabold leading-tight">Bonjour {prenom}</h1>
          <p className="mt-1 text-slate-700">
            Offre actuelle : <strong>{NOMS[etat.offre]}</strong>
            {etat.fin && etat.etat !== "gratuit" && etat.etat !== "expire" ? ` · jusqu'au ${date(etat.fin)}` : ""}
          </p>
        </div>
        <Link href="/parent/offres" className="btn btn-orange">Voir les offres</Link>
      </div>

      <h2 className="mb-3 font-display text-xl font-bold leading-tight">Mes enfants</h2>
      {enfants && enfants.length > 0 ? (
        <div className="mb-8 grid gap-4 sm:grid-cols-2">
          {enfants.map((e) => {
            const questions = (usage ?? []).find((u) => u.student_id === e.id)?.ai_questions ?? 0;
            const derniere = (convs ?? []).find((c) => c.student_id === e.id)?.created_at;
            return (
              <section key={e.id} className="verre p-5">
                <h3 className="font-display text-lg font-bold leading-tight">{e.full_name}</h3>
                <p className="text-sm text-slate-700">{nomNiveau(e.level_id)}</p>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-slate-600">Questions aujourd'hui</dt>
                    <dd className="text-xl font-bold">{questions}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-600">Dernière activité</dt>
                    <dd className="font-bold">{derniere ? heure(derniere) : "Aucune"}</dd>
                  </div>
                </dl>
                <Link href="/parent/historique" className="mt-3 inline-block text-sm font-bold text-vert-ci underline">
                  Voir l'historique
                </Link>
              </section>
            );
          })}
        </div>
      ) : (
        <p className="mb-8 rounded-xl bg-white/60 p-4 text-slate-700">
          Aucun enfant pour l'instant. Ajoute son compte ci-dessous, ou lie un compte déjà créé avec son code famille.
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <section className="verre-fort p-5">
          <h2 className="font-display text-lg font-bold leading-tight">Ajouter un enfant</h2>
          <form action={ajouterEnfant} className="mt-3 flex flex-col gap-3">
            <label className="block text-sm font-bold">
              Nom de l'enfant
              <input name="full_name" required className={CHAMP} />
            </label>
            <label className="block text-sm font-bold">
              Niveau
              <select name="level_id" required defaultValue="" className={CHAMP}>
                <option value="" disabled>Choisir</option>
                {niveaux?.map((n) => (
                  <option key={n.id} value={n.id}>{n.name}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-bold">
              Identifiant de connexion
              <input name="username" required placeholder="ex : kouame.a" className={CHAMP} />
            </label>
            <label className="block text-sm font-bold">
              Mot de passe de l'enfant
              <input name="password" type="password" required className={CHAMP} />
            </label>
            <button className="btn btn-primaire w-full">Créer le compte</button>
          </form>
        </section>

        <section className="verre-fort h-fit p-5">
          <h2 className="font-display text-lg font-bold leading-tight">Lier un enfant déjà inscrit</h2>
          <p className="mt-1 text-sm text-slate-700">
            Ton enfant s'est inscrit seul ? Demande-lui son code famille, affiché sur son espace.
          </p>
          <form action={lierEnfant} className="mt-3 flex gap-2">
            <input
              name="code"
              required
              maxLength={6}
              placeholder="Code (6 caractères)"
              className="w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3 uppercase"
            />
            <button className="btn btn-primaire shrink-0">Lier</button>
          </form>
        </section>
      </div>
    </main>
  );
}
