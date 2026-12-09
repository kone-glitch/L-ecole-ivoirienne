import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { seDeconnecter } from "../actions";
import { ajouterEnfant, lierEnfant } from "./actions";
import BandeauAbonnement from "../BandeauAbonnement";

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

  const nomNiveau = (id: number | null) =>
    niveaux?.find((n) => n.id === id)?.name ?? "Niveau non défini";

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Bonjour {moi?.full_name} 👋</h1>
        <form action={seDeconnecter}>
          <button className="text-sm text-slate-600 underline">Déconnexion</button>
        </form>
      </header>

      <nav className="mb-6 flex flex-wrap gap-3 text-sm font-semibold">
        <Link href="/parent/offres" className="rounded-lg bg-emerald-600 px-3 py-2 text-white hover:bg-emerald-700">
          Offres et abonnement
        </Link>
        <Link href="/parent/historique" className="rounded-lg border px-3 py-2 hover:bg-white">
          Historique
        </Link>
      </nav>

      <BandeauAbonnement userId={user.id} role="parent" />
      {erreur && <p className="mb-4 rounded bg-red-50 p-3 text-red-700">{erreur}</p>}
      {ok && <p className="mb-4 rounded bg-emerald-50 p-3 text-emerald-700">{ok}</p>}

      <section className="mb-10">
        <h2 className="mb-3 text-lg font-semibold">Mes enfants</h2>
        {enfants && enfants.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {enfants.map((e) => (
              <li key={e.id} className="rounded-lg border bg-white p-4">
                <p className="font-medium">{e.full_name}</p>
                <p className="text-sm text-slate-600">{nomNiveau(e.level_id)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate-600">Aucun enfant ajouté pour l'instant.</p>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Lier un enfant déjà inscrit</h2><form action={lierEnfant} className="mb-8 flex gap-2 rounded-lg border bg-white p-4"><input name="code" placeholder="Code famille (6 caractères)" required maxLength={6} className="flex-1 rounded border p-3 uppercase" /><button className="rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-700">Lier</button></form><h2 className="mb-3 text-lg font-semibold">Ajouter un enfant</h2>
        <form action={ajouterEnfant} className="flex flex-col gap-3 rounded-lg border bg-white p-4">
          <input name="full_name" placeholder="Nom de l'enfant" required className="rounded border p-3" />
          <select name="level_id" required defaultValue="" className="rounded border p-3">
            <option value="" disabled>Niveau</option>
            {niveaux?.map((n) => (
              <option key={n.id} value={n.id}>{n.name}</option>
            ))}
          </select>
          <input name="username" placeholder="Identifiant de connexion (ex : kouame.a)" required className="rounded border p-3" />
          <input name="password" type="password" placeholder="Mot de passe de l'enfant" required className="rounded border p-3" />
          <button className="rounded-lg bg-emerald-600 p-3 font-semibold text-white hover:bg-emerald-700">
            Créer le compte
          </button>
        </form>
      </section>
    </main>
  );
}

