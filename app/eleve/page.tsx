import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { etatAbonnement } from "@/lib/abonnement";
import { seDeconnecter } from "../actions";
import BandeauAbonnement from "../BandeauAbonnement";

const NOMS: Record<string, string> = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };
const date = (d: string) =>
  new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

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

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <header className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Salut {moi.full_name} 👋</h1>
          <p className="text-sm text-slate-600">{niveau?.name}</p>
        </div>
        <form action={seDeconnecter}>
          <button className="text-sm text-slate-600 underline">Déconnexion</button>
        </form>
      </header>

      <BandeauAbonnement userId={user.id} role="eleve" />{!moi.parent_id && moi.family_code && (<div className="mb-6 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm"><p className="font-semibold">Ton code famille : <span className="font-mono text-lg tracking-widest">{moi.family_code}</span></p><p className="text-slate-600">Donne ce code à ton parent : il pourra lier ton compte au sien pour suivre ton travail et gérer ton abonnement.</p></div>)}

      <div className="mb-6 rounded-lg border bg-white p-4 text-sm">
        <p className="font-semibold">Mon offre : {NOMS[etat.offre]}</p>
        {etat.fin && etat.etat !== "gratuit" && etat.etat !== "expire" && (
          <p className="text-slate-600">Valable jusqu'au {date(etat.fin)}.</p>
        )}
        <p className="text-slate-600">
          Questions au tuteur aujourd'hui : {utilisees} sur {lim?.ai_questions_per_day ?? "?"}
        </p>
        {etat.offre === "gratuit" && (
          <p className="mt-1"><Link href="/eleve/offres" className="font-semibold text-emerald-700 underline">Voir les offres et m'abonner</Link></p>
        )}
      </div>

      <div className="mb-8 rounded-lg border border-dashed border-emerald-400 bg-emerald-50 p-5">
        <p className="font-semibold">Tuteur IA</p>
        <p className="text-sm text-slate-600">
          <Link href="/eleve/tuteur" className="font-semibold text-emerald-700 underline">Pose tes questions de cours</Link>
          {" · "}
          <Link href="/eleve/historique" className="text-emerald-700 underline">Mes conversations</Link>
        </p>
      </div>

      <h2 className="mb-3 text-lg font-semibold">Bibliothèque</h2>
      {contenus && contenus.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {contenus.map((c) => (
            <li key={c.id} className="rounded-lg border bg-white p-4">
              <p className="font-medium">{c.title}</p>
              <p className="text-sm text-slate-600">
                {c.type}
                {c.exam_year ? ` · ${c.exam_year}` : ""}
              </p>
              {c.has_body || c.file_path ? (
                <Link href={`/eleve/cours?id=${c.id}`} className="mt-2 inline-block text-sm font-semibold text-emerald-700 underline">
                  Ouvrir
                </Link>
              ) : (
                <p className="mt-2 text-sm text-slate-400">Contenu à venir</p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-slate-600">Les contenus arrivent bientôt.</p>
      )}
    </main>
  );
}


