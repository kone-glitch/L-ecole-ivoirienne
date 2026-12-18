import { enDollars } from "@/lib/dollars";
import { tauxDuJour } from "@/lib/taux-dollar";
import NoteTaux from "@/app/admin/NoteTaux";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { reverifierPaiement } from "./actions";

export const dynamic = "force-dynamic";

const STATUTS = {
  success: { nom: "Réussi", classe: "is-ok" },
  pending: { nom: "En attente", classe: "is-attente" },
  failed: { nom: "Échoué", classe: "is-echec" },
} as const;
type Statut = keyof typeof STATUTS;

const PERIODES = { "7": 7, "30": 30, "90": 90, tout: null } as const;
type Periode = keyof typeof PERIODES;

const OFFRES: Record<string, string> = { standard: "Standard", premium: "Premium", gratuit: "Gratuit" };
const DUREES: Record<string, string> = { jour: "1 jour", semaine: "1 semaine", mois: "1 mois", annee: "1 an" };
const quand = (d: string) =>
  new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Abidjan" }).format(new Date(d));

function moyen(methode: string | null) {
  const m = (methode ?? "").toLowerCase();
  if (m.includes("wave")) return "Wave";
  if (m.includes("orange")) return "Orange Money";
  if (m.includes("mtn")) return "MTN MoMo";
  if (m.includes("moov")) return "Moov Money";
  if (m.includes("djamo")) return "Djamo";
  if (m.includes("checkout")) return "Page de paiement";
  return "—";
}

export default async function Paiements({
  searchParams,
}: {
  searchParams: Promise<{ statut?: string; periode?: string; ok?: string; erreur?: string }>;
}) {
  await requirePrincipalAdmin();
  const taux = await tauxDuJour();
  const montant = (n: number) => enDollars(n, taux);
  const { statut: s, periode: pr, ok, erreur } = await searchParams;
  const statut = (s && s in STATUTS ? s : "") as Statut | "";
  const periode = (pr && pr in PERIODES ? pr : "30") as Periode;
  const jours = PERIODES[periode];

  const admin = createAdminClient();
  let requete = admin
    .from("payments")
    .select("id, parent_id, student_id, plan_id, provider, payment_method, amount_xof, status, created_at, paid_at")
    .in("provider", ["saspay", "jeko"])
    .order("created_at", { ascending: false })
    .limit(200);
  if (statut) requete = requete.eq("status", statut);
  if (jours) requete = requete.gte("created_at", new Date(Date.now() - jours * 86_400_000).toISOString());

  const [{ data: paiements }, { data: plans }] = await Promise.all([
    requete,
    admin.from("plans").select("id, tier, period"),
  ]);
  const lignes = paiements ?? [];

  const ids = Array.from(new Set(lignes.flatMap((p) => [p.parent_id, p.student_id]).filter(Boolean))) as string[];
  const { data: profils } = ids.length
    ? await admin.from("profiles").select("id, full_name").in("id", ids)
    : { data: [] as { id: string; full_name: string | null }[] };
  const nom = (id: string | null) => (id ? profils?.find((p) => p.id === id)?.full_name || "Compte sans nom" : null);
  const offre = (id: number | null) => {
    if (id === null) return "LEI Spécial";
    const p = plans?.find((x) => x.id === id);
    return p ? `${OFFRES[p.tier] ?? p.tier} · ${DUREES[p.period] ?? p.period}` : "—";
  };

  const total = (st: Statut) => lignes.filter((p) => p.status === st);
  const encaisse = total("success").reduce((t, p) => t + (p.amount_xof ?? 0), 0);

  const lien = (changes: Record<string, string>) => {
    const q = new URLSearchParams({ ...(statut ? { statut } : {}), periode, ...changes });
    for (const [k, v] of Array.from(q.entries())) if (!v) q.delete(k);
    return `/admin/paiements?${q.toString()}`;
  };

  return (
    <main className="tdb">
      <header className="tdb-entete">
        <div>
          <p className="admin-eyebrow">VENTES</p>
          <h2>Paiements</h2>
          <p>Seul un paiement confirmé par le prestataire active un abonnement.</p>
          <Link href="/admin/paiements/examens" className="pay-reverifier">Paiements des grands examens</Link>
        </div>
      </header>

      <NoteTaux taux={taux} />

      {ok && <p className="site-settings-success" role="status">{ok}</p>}
      {erreur && <p className="site-settings-error" role="alert">{erreur}</p>}

      <div className="tdb-grille">
        <div className="tdb-carte tdb-vente"><p className="tdb-carte-titre">Encaissé sur la période</p><p className="tdb-carte-valeur">{montant(encaisse)}</p></div>
        <div className="tdb-carte"><p className="tdb-carte-titre">Réussis</p><p className="tdb-carte-valeur">{total("success").length}</p></div>
        <div className="tdb-carte"><p className="tdb-carte-titre">En attente</p><p className="tdb-carte-valeur">{total("pending").length}</p></div>
        <div className="tdb-carte"><p className="tdb-carte-titre">Échoués</p><p className="tdb-carte-valeur">{total("failed").length}</p></div>
      </div>

      <nav className="pay-filtres" aria-label="Filtres">
        <div>
          {([["", "Tous"], ["success", "Réussis"], ["pending", "En attente"], ["failed", "Échoués"]] as const).map(([v, t]) => (
            <Link key={t} href={lien({ statut: v })} className={statut === v ? "is-active" : ""} aria-current={statut === v ? "page" : undefined}>{t}</Link>
          ))}
        </div>
        <div>
          {([["7", "7 jours"], ["30", "30 jours"], ["90", "90 jours"], ["tout", "Tout"]] as const).map(([v, t]) => (
            <Link key={v} href={lien({ periode: v })} className={periode === v ? "is-active" : ""} aria-current={periode === v ? "page" : undefined}>{t}</Link>
          ))}
        </div>
      </nav>

      {lignes.length === 0 ? (
        <p className="tdb-vide">Aucun paiement pour ces filtres.</p>
      ) : (
        <div className="pay-table-wrap">
          <table className="pay-table">
            <thead>
              <tr><th>Date</th><th>Payeur</th><th>Offre</th><th>Moyen</th><th className="num">Montant</th><th>Statut</th><th><span className="sr-only">Action</span></th></tr>
            </thead>
            <tbody>
              {lignes.map((p) => {
                const st = STATUTS[p.status as Statut] ?? { nom: p.status, classe: "" };
                const eleve = nom(p.student_id);
                return (
                  <tr key={p.id}>
                    <td>{quand(p.created_at)}</td>
                    <td>
                      {nom(p.parent_id) ?? eleve ?? "—"}
                      {p.parent_id && eleve && <span className="pay-sous">pour {eleve}</span>}
                    </td>
                    <td>{offre(p.plan_id)}</td>
                    <td>{moyen(p.payment_method)}</td>
                    <td className="num">{montant(p.amount_xof ?? 0)}</td>
                    <td><span className={`pay-badge ${st.classe}`}>{st.nom}</span></td>
                    <td>
                      {p.status === "pending" && p.provider === "saspay" && (
                        <form action={reverifierPaiement}>
                          <input type="hidden" name="id" value={p.id} />
                          <input type="hidden" name="statut" value={statut} />
                          <button className="pay-reverifier" title="Redemander l’état au prestataire">
                            <RefreshCw size={14} aria-hidden="true" /> Revérifier
                          </button>
                        </form>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {lignes.length === 200 && <p className="tdb-note">Seuls les 200 plus récents sont affichés.</p>}
        </div>
      )}
    </main>
  );
}
