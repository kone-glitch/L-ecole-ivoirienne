import { enDollars } from "@/lib/dollars";
import { tauxDuJour } from "@/lib/taux-dollar";
import Link from "next/link";
import { requireAdminPermission } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { specialDesEleves } from "@/lib/special-suivi";
import BoutonConfirme from "../../BoutonConfirme";
import { activerManuellement, retirerAbonnement } from "./actions";

const NOMS: Record<string, string> = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };
const PERIODES: Record<string, string> = { jour: "1 jour", semaine: "1 semaine", mois: "1 mois", annee: "1 an" };
const ROLES: Record<string, string> = { parent: "Parent", student: "Élève", admin: "Admin" };
const RANG: Record<string, number> = { gratuit: 0, standard: 1, premium: 2 };
const date = (d: string) =>
  new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; erreur?: string; ok?: string }>;
}) {
  const { q, erreur, ok } = await searchParams;
  const access = await requireAdminPermission("users:read");
  const taux = access.isPrincipal ? await tauxDuJour() : null;
  const prix = (n: number) => enDollars(n, taux);
  const supabase = createAdminClient();
  const peutGerer = access.isPrincipal || access.permissions.includes("users:manage");

  const recherche = (q ?? "").replace(/[^A-Za-zÀ-ÿ0-9 +._-]/g, "").trim().slice(0, 40);
  type Compte = {
    id: string;
    full_name: string;
    phone: string | null;
    role: string;
    level_id: number | null;
    parent_id: string | null;
    created_at: string;
  };
  const requeteComptes = () => supabase
    .from("profiles")
    .select("id, full_name, phone, role, level_id, parent_id, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  let comptes: Compte[];
  if (recherche) {
    const motif = recherche.replace(/[\\%_]/g, "\\$&");
    const [parNom, parTelephone] = await Promise.all([
      requeteComptes().ilike("full_name", `%${motif}%`),
      requeteComptes().ilike("phone", `%${motif}%`),
    ]);
    const uniques = new Map<string, Compte>();
    for (const compte of [...(parNom.data ?? []), ...(parTelephone.data ?? [])]) {
      uniques.set(compte.id, compte);
    }
    comptes = Array.from(uniques.values())
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, 100);
  } else {
    const { data } = await requeteComptes();
    comptes = data ?? [];
  }

  const liste = comptes;
  const parentIds = Array.from(
    new Set(liste.map((c) => c.parent_id).filter((x): x is string => Boolean(x)))
  );
  const tousIds = Array.from(new Set([...liste.map((c) => c.id), ...parentIds]));

  const { data: parents } = parentIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", parentIds)
    : { data: [] };
  const { data: abonnements } = tousIds.length
    ? await supabase
        .from("subscriptions")
        .select("parent_id, student_id, tier, starts_at, ends_at")
        .in("parent_id", tousIds)
        .eq("status", "active")
        .gt("ends_at", new Date().toISOString())
    : { data: [] };
  const { data: niveaux } = await supabase.from("levels").select("id, name");
  const { data: plans } = await supabase
    .from("plans")
    .select("id, tier, period, price_xof, duration_days")
    .eq("active", true)
    .order("duration_days");

  const specialDe = await specialDesEleves(liste.filter((c) => c.role === "student").map((c) => c.id));

  const maintenant = Date.now();
  const offreDe = (id: string, parentId: string | null, role: string) => {
    const deLui = (abonnements ?? []).filter((a) =>
      role === "student"
        ? a.parent_id === id || a.student_id === id || (!a.student_id && parentId && a.parent_id === parentId)
        : a.parent_id === id && !a.student_id,
    );
    const actives = deLui.filter(
      (a) => new Date(a.starts_at).getTime() <= maintenant && new Date(a.ends_at).getTime() > maintenant
    );
    if (actives.length === 0) return { offre: "gratuit", fin: null as string | null };
    const meilleure = actives.reduce((a, b) => (RANG[b.tier] > RANG[a.tier] ? b : a)).tier;
    const fin = Math.max(
      ...deLui.filter((a) => a.tier === meilleure).map((a) => new Date(a.ends_at).getTime())
    );
    return { offre: meilleure as string, fin: new Date(fin).toISOString() as string | null };
  };
  const nomNiveau = (id: number | null) => niveaux?.find((n) => n.id === id)?.name ?? "niveau inconnu";
  const nomParent = (id: string | null) => parents?.find((p) => p.id === id)?.full_name ?? "";





  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <header className="mb-6"><h1 className="font-display text-3xl font-bold leading-tight">Utilisateurs et abonnements</h1></header>

      {erreur && <p className="mb-4 rounded bg-red-50 p-3 text-red-700">{erreur}</p>}
      {ok && <p className="mb-4 rounded bg-emerald-50 p-3 text-emerald-700">{ok}</p>}

      <form className="mb-6 flex gap-2">
        <input
          name="q"
          defaultValue={recherche}
          placeholder="Chercher par nom ou téléphone"
          className="flex-1 rounded border p-3"
        />
        <button className="rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-700">
          Chercher
        </button>
      </form>

      <p className="mb-3 text-sm text-slate-600">
        {liste.length} compte{liste.length > 1 ? "s" : ""} affiché{liste.length > 1 ? "s" : ""} (100 au maximum, les plus récents d'abord).
      </p>

      <ul className="flex flex-col gap-3">
        {liste.map((c) => {
          const o = offreDe(c.id, c.parent_id, c.role);
          const special = (specialDe.get(c.id) ?? []).filter((m) => m.actif);
          return (
            <li key={c.id} className="rounded-lg border bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">
                    {c.full_name}
                    <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-xs">{ROLES[c.role] ?? c.role}</span>
                  </p>
                  <p className="text-sm text-slate-600">
                    {c.phone ?? "pas de téléphone"}
                    {c.role === "student" ? ` · ${nomNiveau(c.level_id)}` : ""}
                    {c.parent_id ? ` · lié à ${nomParent(c.parent_id)}` : c.role === "student" ? " · non lié à un parent" : ""}
                  </p>
                  {special.length ? (
                    <p className="text-sm text-slate-700">
                      <strong>LEI Spécial :</strong> {special.map((m) => `${m.matiere} ${NOMS[m.niveau]} (${date(m.fin)})`).join(", ")}
                    </p>
                  ) : null}
                </div>
                <p className="text-sm font-semibold">
                  {NOMS[o.offre]}
                  {o.fin ? ` jusqu'au ${date(o.fin)}` : ""}
                </p>
              </div>

              {c.role !== "admin" && peutGerer && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-semibold text-emerald-700">
                    Gérer l'abonnement
                  </summary>
                  {!access.isPrincipal ? (
                    <p className="mt-3 text-sm text-slate-600">
                      L'activation d'un paiement reçu hors du site est réservée à l'administrateur principal.
                    </p>
                  ) : (
                  <form action={activerManuellement} className="mt-3 grid gap-2 sm:grid-cols-2">
                    <input type="hidden" name="user_id" value={c.id} />
                    <select name="plan_id" required defaultValue="" className="rounded border p-2">
                      <option value="" disabled>Offre et durée</option>
                      {plans?.map((p) => (
                        <option key={p.id} value={p.id}>
                          {NOMS[p.tier]} · {PERIODES[p.period] ?? p.period} — {prix(p.price_xof)}
                        </option>
                      ))}
                    </select>
                    <select name="moyen" required defaultValue="" className="rounded border p-2">
                      <option value="" disabled>Moyen de paiement reçu</option>
                      <option value="wave">Wave</option>
                      <option value="orange">Orange Money</option>
                      <option value="mtn">MTN Money</option>
                      <option value="moov">Moov Money</option>
                      <option value="especes">Espèces</option>
                      <option value="autre">Autre</option>
                    </select>
                    <input
                      name="reference"
                      required
                      placeholder="Référence de la transaction reçue"
                      className="rounded border p-2 sm:col-span-2"
                    />
                    <button className="rounded-lg bg-emerald-600 p-2 font-semibold text-white hover:bg-emerald-700 sm:col-span-2">
                      Activer l'abonnement
                    </button>
                  </form>
                  )}
                  {o.offre !== "gratuit" && (
                    <form action={retirerAbonnement} className="mt-2">
                      <input type="hidden" name="user_id" value={c.id} />
                      <BoutonConfirme
                        message="Retirer l'abonnement de ce compte ? Il repassera en offre Gratuite."
                        className="rounded border border-red-300 px-3 py-1 text-sm text-red-600 hover:bg-red-50"
                      >
                        Retirer l'abonnement
                      </BoutonConfirme>
                    </form>
                  )}
                </details>
              )}
            </li>
          );
        })}
      </ul>
      {liste.length === 0 && <p className="text-slate-600">Aucun compte trouvé.</p>}
    </main>
  );
}
