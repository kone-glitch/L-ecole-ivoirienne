import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const NOMS: Record<string, string> = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };
const RANG: Record<string, number> = { gratuit: 0, standard: 1, premium: 2 };
const date = (d: string) =>
  new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

type Profil = {
  id: string;
  full_name: string;
  phone: string | null;
  role: string;
  level_id: number | null;
  parent_id: string | null;
  created_at: string;
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const session = await createClient();
  const {
    data: { user },
  } = await session.auth.getUser();
  if (!user) redirect("/connexion");
  const { data: moi } = await session.from("profiles").select("role").eq("id", user.id).single();
  if (moi?.role !== "admin") redirect("/parent");

  const admin = createAdminClient();
  const { data: tous } = await admin
    .from("profiles")
    .select("id, full_name, phone, role, level_id, parent_id, created_at")
    .in("role", ["parent", "student", "admin"])
    .order("created_at", { ascending: false })
    .limit(1000);
  const profils = (tous ?? []) as Profil[];
  const { data: niveaux } = await admin.from("levels").select("id, name");
  const { data: abonnements } = await admin
    .from("subscriptions")
    .select("parent_id, tier, starts_at, ends_at")
    .eq("status", "active")
    .gt("ends_at", new Date().toISOString());

  const maintenant = Date.now();
  const adultes = profils.filter((p) => p.role !== "student");
  const eleves = profils.filter((p) => p.role === "student");
  const sansParent = eleves.filter((e) => !e.parent_id);
  const enfantsDe = (id: string) => eleves.filter((e) => e.parent_id === id);
  const nomNiveau = (id: number | null) => niveaux?.find((n) => n.id === id)?.name ?? "niveau inconnu";

  const offreDe = (id: string) => {
    const siens = (abonnements ?? []).filter((a) => a.parent_id === id);
    const actives = siens.filter(
      (a) => new Date(a.starts_at).getTime() <= maintenant && new Date(a.ends_at).getTime() > maintenant
    );
    if (actives.length === 0) return { offre: "gratuit", fin: null as string | null };
    const meilleure = actives.reduce((a, b) => (RANG[b.tier] > RANG[a.tier] ? b : a)).tier;
    const fin = Math.max(
      ...siens.filter((a) => a.tier === meilleure).map((a) => new Date(a.ends_at).getTime())
    );
    return { offre: meilleure as string, fin: new Date(fin).toISOString() as string | null };
  };

  const rech = (q ?? "").replace(/[^A-Za-zÀ-ÿ0-9 +._-]/g, "").toLowerCase().trim().slice(0, 40);
  const correspond = (p: Profil) =>
    !rech || p.full_name.toLowerCase().includes(rech) || (p.phone ?? "").includes(rech);
  const familles = adultes.filter((p) => correspond(p) || enfantsDe(p.id).some(correspond));
  const orphelins = sansParent.filter(correspond);

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Familles : parents et élèves</h1>
        <div className="flex gap-4 text-sm">
          <Link href="/admin/utilisateurs" className="font-semibold text-emerald-700 underline">Utilisateurs</Link>
          <Link href="/admin" className="text-slate-600 underline">Administration</Link>
        </div>
      </header>

      <div className="mb-6 grid grid-cols-3 gap-3 text-center text-sm">
        <div className="rounded-lg border bg-white p-3">
          <p className="text-2xl font-bold">{adultes.length}</p>
          <p className="text-slate-600">Parents et admins</p>
        </div>
        <div className="rounded-lg border bg-white p-3">
          <p className="text-2xl font-bold">{eleves.length}</p>
          <p className="text-slate-600">Élèves</p>
        </div>
        <div className="rounded-lg border bg-white p-3">
          <p className="text-2xl font-bold">{sansParent.length}</p>
          <p className="text-slate-600">Élèves non liés</p>
        </div>
      </div>

      <form className="mb-6 flex gap-2">
        <input
          name="q"
          defaultValue={rech}
          placeholder="Chercher un parent ou un élève (nom ou téléphone)"
          className="flex-1 rounded border p-3"
        />
        <button className="rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-700">
          Chercher
        </button>
      </form>

      <h2 className="mb-3 text-lg font-semibold">Parents et leurs enfants ({familles.length})</h2>
      <ul className="mb-10 flex flex-col gap-3">
        {familles.map((p) => {
          const enfants = enfantsDe(p.id);
          const o = offreDe(p.id);
          return (
            <li key={p.id} className="rounded-lg border bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">
                    {p.full_name}
                    {p.role === "admin" && (
                      <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-xs">Admin</span>
                    )}
                  </p>
                  <p className="text-sm text-slate-600">{p.phone ?? "pas de téléphone"}</p>
                </div>
                <p className="text-sm font-semibold">
                  {NOMS[o.offre]}
                  {o.fin ? ` jusqu'au ${date(o.fin)}` : ""}
                </p>
              </div>
              {enfants.length > 0 ? (
                <ul className="mt-3 space-y-1 border-t pt-3 text-sm">
                  {enfants.map((e) => (
                    <li key={e.id} className="flex flex-wrap justify-between gap-2">
                      <span className="font-medium">{e.full_name}</span>
                      <span className="text-slate-600">
                        {nomNiveau(e.level_id)} · {e.phone ?? "pas de téléphone"} · inscrit le {date(e.created_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 border-t pt-3 text-sm text-slate-500">Aucun enfant lié.</p>
              )}
            </li>
          );
        })}
        {familles.length === 0 && <p className="text-slate-600">Aucun résultat.</p>}
      </ul>

      <h2 className="mb-3 text-lg font-semibold">Élèves non liés à un parent ({orphelins.length})</h2>
      <ul className="flex flex-col gap-2">
        {orphelins.map((e) => (
          <li key={e.id} className="rounded-lg border bg-white p-3 text-sm">
            <p className="font-medium">{e.full_name}</p>
            <p className="text-slate-600">
              {nomNiveau(e.level_id)} · {e.phone ?? "pas de téléphone"} · inscrit le {date(e.created_at)}
            </p>
          </li>
        ))}
        {orphelins.length === 0 && <p className="text-slate-600">Tous les élèves sont liés à un parent.</p>}
      </ul>
    </main>
  );
}
