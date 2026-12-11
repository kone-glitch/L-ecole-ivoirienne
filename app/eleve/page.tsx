import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { etatAbonnement } from "@/lib/abonnement";
import BandeauAbonnement from "../BandeauAbonnement";
import AvisDashboardSummary from "../AvisDashboardSummary";
import { poserQuestion } from "./tuteur/actions";

const NOMS: Record<string, string> = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };
const TYPES: Record<string, string> = {
  cours: "Cours",
  exercice: "Exercice",
  annale: "Annale",
  corrige: "Corrigé",
  examen_blanc: "Examen blanc",
  fiche: "Fiche",
  programme: "Programme",
};
const date = (d: string) =>
  new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const heure = (d: string) =>
  new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default async function Page() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase
    .from("profiles")
    .select("full_name, role, level_id, parent_id, family_code")
    .eq("id", user.id)
    .single();
  if (moi?.role !== "student") redirect("/parent");

  const { data: niveau } = await supabase.from("levels").select("name").eq("id", moi.level_id).single();

  // Seuls les contenus publiés et autorisés par l'offre sont renvoyés
  const { data: contenus } = await supabase
    .from("resources")
    .select("id, title, type, exam_year, has_body, file_path")
    .eq("level_id", moi.level_id)
    .order("created_at", { ascending: false });
  const { data: recentes } = await supabase
    .from("conversations")
    .select("id, title, created_at")
    .eq("student_id", user.id)
    .order("created_at", { ascending: false })
    .limit(4);

  const etat = await etatAbonnement(user.id);
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const { data: lim } = await supabase
    .from("tier_limits")
    .select("ai_questions_per_day")
    .eq("tier", etat.offre)
    .single();
  const { data: usage } = await supabase
    .from("usage_daily")
    .select("ai_questions")
    .eq("student_id", user.id)
    .eq("day", aujourdhui)
    .maybeSingle();
  const utilisees = usage?.ai_questions ?? 0;
  const limite = lim?.ai_questions_per_day ?? 0;
  const part = limite > 0 ? Math.min(100, Math.round((utilisees / limite) * 100)) : 0;
  const prenom = (moi.full_name ?? "").split(" ")[0];

  return (
    <main className="mx-auto max-w-5xl">
      <AvisDashboardSummary />
      <BandeauAbonnement userId={user.id} role="eleve" />

      <section className="verre-fort mb-6 p-6">
        <p className="text-sm font-bold text-slate-600">{niveau?.name}</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold leading-tight">
          Salut {prenom}, que veux-tu comprendre aujourd'hui ?
        </h1>
        <form action={poserQuestion} className="mt-5 flex flex-col gap-3">
          <input type="hidden" name="c" value="" />
          <textarea
            name="question"
            rows={3}
            maxLength={600}
            required
            placeholder="Écris ta question de cours ou recopie ton exercice..."
            className="w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              Questions aujourd'hui : {utilisees} sur {limite || "?"}
            </p>
            <button className="btn btn-primaire">Demander au tuteur</button>
          </div>
        </form>
      </section>

      <div className="grid gap-6 md:grid-cols-[1.4fr_1fr]">
        <section>
          <h2 className="mb-3 font-display text-xl font-bold leading-tight">Ta bibliothèque</h2>
          {contenus && contenus.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {contenus.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/80 bg-white/70 p-4">
                  <div className="min-w-0">
                    <p className="truncate font-bold">{c.title}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                      <span className="puce puce-gris">{TYPES[c.type] ?? c.type}</span>
                      {c.exam_year ? <span>{c.exam_year}</span> : null}
                    </p>
                  </div>
                  {c.has_body || c.file_path ? (
                    <Link href={`/eleve/cours?id=${c.id}`} className="btn btn-verre shrink-0">Ouvrir</Link>
                  ) : (
                    <span className="shrink-0 text-sm text-slate-500">Bientôt</span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl bg-white/60 p-4 text-slate-700">
              Les cours de ta classe arrivent bientôt. En attendant, pose tes questions au tuteur.
            </p>
          )}
        </section>

        <aside className="flex flex-col gap-4">
          <section className="verre p-5">
            <h2 className="font-display text-lg font-bold leading-tight">Mon offre : {NOMS[etat.offre]}</h2>
            {etat.fin && etat.etat !== "gratuit" && etat.etat !== "expire" ? (
              <p className="mt-1 text-sm text-slate-700">Valable jusqu'au {date(etat.fin)}.</p>
            ) : null}
            <div className="mt-3 h-2 rounded-full bg-slate-200">
              <div
                className={`h-2 rounded-full ${part >= 100 ? "bg-stylo" : "bg-vert-ci"}`}
                style={{ width: `${part}%` }}
              />
            </div>
            <p className="mt-2 text-sm text-slate-700">
              {part >= 100
                ? "Limite du jour atteinte. Reviens demain ou passe à une offre supérieure."
                : `${utilisees} question${utilisees > 1 ? "s" : ""} posée${utilisees > 1 ? "s" : ""} aujourd'hui sur ${limite || "?"}.`}
            </p>
            <Link href="/eleve/offres" className="mt-3 inline-block text-sm font-bold text-vert-ci underline">
              {etat.offre === "gratuit" ? "Voir les offres et m'abonner" : "Gérer mon abonnement"}
            </Link>
          </section>

          {!moi.parent_id && moi.family_code ? (
            <section className="verre-vert p-5">
              <h2 className="font-display text-lg font-bold leading-tight">Ton code famille</h2>
              <p className="mt-2 font-mono text-2xl font-bold tracking-widest">{moi.family_code}</p>
              <p className="mt-2 text-sm text-slate-700">
                Donne ce code à ton parent : il pourra lier ton compte au sien pour suivre ton travail et gérer ton abonnement.
              </p>
            </section>
          ) : null}

          <section className="verre p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold leading-tight">Dernières conversations</h2>
              <Link href="/eleve/historique" className="text-sm font-bold text-vert-ci underline">Tout voir</Link>
            </div>
            {recentes && recentes.length > 0 ? (
              <ul className="mt-3 flex flex-col gap-2">
                {recentes.map((c) => (
                  <li key={c.id}>
                    <Link href={`/eleve/tuteur?c=${c.id}`} className="block rounded-lg bg-white/60 px-3 py-2 hover:bg-white/90">
                      <p className="truncate text-sm font-bold">{c.title ?? "Conversation"}</p>
                      <p className="text-xs text-slate-600">{heure(c.created_at)}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-slate-700">Aucune conversation pour l'instant.</p>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}
