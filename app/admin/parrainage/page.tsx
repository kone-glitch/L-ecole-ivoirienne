import { enDollars, enFcfa } from "@/lib/dollars";
import { tauxDuJour } from "@/lib/taux-dollar";
import NoteTaux from "@/app/admin/NoteTaux";
import ChampMontant from "@/app/admin/ChampMontant";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { OPERATEURS } from "@/lib/parrainage";
import {
  annulerCommission,
  enregistrerReglagesGeneraux,
  enregistrerMoyensRetrait,
  enregistrerTauxOffre,
  modifierParrain,
  traiterRetrait,
} from "./actions";

export const dynamic = "force-dynamic";

const quand = (d: string) =>
  new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Abidjan" }).format(new Date(d));

export default async function Parrainage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; erreur?: string }>;
}) {
  await requirePrincipalAdmin();
  const tauxDollar = await tauxDuJour();
  const montant = (n: number) => enDollars(n, tauxDollar);
  const { ok, erreur } = await searchParams;
  const admin = createAdminClient();

  const [{ data: config }, { data: taux }, { data: retraits }, { data: parrains }, { data: commissions }, { data: filleuls }, { data: refus }] =
    await Promise.all([
      admin.from("referral_config").select("*").eq("singleton", true).maybeSingle(),
      admin.from("referral_settings").select("*").order("tier"),
      admin.from("referral_withdrawals").select("*").order("created_at", { ascending: false }).limit(50),
      admin.from("referrers").select("*").order("created_at", { ascending: false }).limit(200),
      admin
        .from("referral_commissions")
        .select("id, referrer_id, base_xof, amount_xof, status, available_at, created_at")
        .order("created_at", { ascending: false })
        .limit(40),
      admin.from("profiles").select("referred_by").not("referred_by", "is", null),
      admin.from("referral_refus").select("payment_id, referrer_id, motif, cree_le").order("cree_le", { ascending: false }).limit(30),
    ]);

  const ids = Array.from(
    new Set([...(parrains ?? []).map((p) => p.user_id), ...(retraits ?? []).map((r) => r.referrer_id), ...(refus ?? []).map((r) => r.referrer_id)]),
  );
  const { data: profils } = ids.length
    ? await admin.from("profiles").select("id, full_name, role").in("id", ids)
    : { data: [] as { id: string; full_name: string; role: string }[] };
  const nom = (id: string) => profils?.find((p) => p.id === id)?.full_name || "Compte sans nom";
  const nbFilleuls = (id: string) => (filleuls ?? []).filter((f) => f.referred_by === id).length;

  // Soldes : seulement pour les parrains ayant au moins une commission ou un filleul
  const actifs = (parrains ?? []).filter((p) => nbFilleuls(p.user_id) > 0).slice(0, 60);
  const soldes = new Map<string, { gagne: number; solde: number; verse: number }>();
  await Promise.all(
    actifs.map(async (p) => {
      const { data } = await admin.rpc("referral_balance", { p_user: p.user_id });
      const l = (Array.isArray(data) ? data[0] : data) as Record<string, number> | undefined;
      soldes.set(p.user_id, {
        gagne: Number(l?.available_xof ?? 0) + Number(l?.waiting_xof ?? 0),
        solde: Number(l?.balance_xof ?? 0),
        verse: Number(l?.paid_xof ?? 0),
      });
    }),
  );

  const enAttente = (retraits ?? []).filter((r) => r.status === "requested");
  const traites = (retraits ?? []).filter((r) => r.status !== "requested").slice(0, 15);
  const totalCommissions = (commissions ?? []).filter((c) => c.status === "valid").reduce((s, c) => s + c.amount_xof, 0);

  return (
    <main className="tdb">
      <header className="tdb-entete">
        <div>
          <p className="admin-eyebrow">VENTES</p>
          <h2>Parrainage</h2>
          <p>Vous réglez les commissions, la réduction des invités et les frais de retrait. Rien n’est versé automatiquement.</p>
        </div>
        <span className={`pay-badge ${config?.enabled ? "is-ok" : "is-echec"}`}>{config?.enabled ? "Actif" : "Désactivé"}</span>
      </header>

      {ok && <p className="site-settings-success" role="status">{ok}</p>}
      {erreur && <p className="site-settings-error" role="alert">{erreur}</p>}
      {!config && (
        <p className="site-settings-error" role="alert">
          Les tables du parrainage ne sont pas encore installées dans la base de données.
        </p>
      )}

      <div className="tdb-grille">
        <div className="tdb-carte tdb-vente"><p className="tdb-carte-titre">Retraits à traiter</p><p className="tdb-carte-valeur">{enAttente.length}</p></div>
        <div className="tdb-carte"><p className="tdb-carte-titre">Parrains</p><p className="tdb-carte-valeur">{parrains?.length ?? 0}</p></div>
        <div className="tdb-carte"><p className="tdb-carte-titre">Comptes invités</p><p className="tdb-carte-valeur">{filleuls?.length ?? 0}</p></div>
        <div className="tdb-carte"><p className="tdb-carte-titre">Commissions récentes</p><p className="tdb-carte-valeur">{montant(totalCommissions)}</p></div>
      </div>

      <NoteTaux taux={tauxDollar} />

      {config && (
        <section className="tdb-panneau">
          <h3>Réglages généraux</h3>
          <form action={enregistrerReglagesGeneraux} className="parr-form">
            <label className="couv-case">
              <input type="checkbox" name="enabled" defaultChecked={config.enabled} />
              <span><strong>Parrainage actif</strong><small>Désactivé : aucun lien, aucune réduction, aucune nouvelle commission.</small></span>
            </label>
            <label className="admin-field">
              <span>Délai avant disponibilité (jours)</span>
              <input name="hold_days" type="number" min={0} max={60} defaultValue={config.hold_days} />
            </label>
            <label className="admin-field">
              <span>Retrait minimum</span>
              <ChampMontant name="min_payout_xof" xof={config.min_payout_xof ?? null} taux={tauxDollar?.fcfa ?? null} libelle="Retrait minimum" />
            </label>
            <label className="admin-field">
              <span>Frais de retrait (%)</span>
              <input name="withdrawal_fee_pct" type="number" step="0.5" min={0} max={50} defaultValue={Number(config.withdrawal_fee_pct)} />
            </label>
            <label className="admin-field">
              <span>Retrait maximum, vide = aucun</span>
              <ChampMontant name="max_payout_xof" xof={config.max_payout_xof ?? null} taux={tauxDollar?.fcfa ?? null} libelle="Retrait maximum" />
            </label>
            <label className="admin-field">
              <span>Plafond par commission, vide = aucun</span>
              <ChampMontant name="max_commission_xof" xof={config.max_commission_xof ?? null} taux={tauxDollar?.fcfa ?? null} libelle="Plafond par commission" />
            </label>
            <label className="couv-case">
              <input type="checkbox" name="premier_paiement_seulement" defaultChecked={config.premier_paiement_seulement} />
              <span><strong>Premier paiement seulement</strong><small>Une seule commission par personne invitée.</small></span>
            </label>
            <label className="couv-case">
              <input type="checkbox" name="retraits_ouverts" defaultChecked={config.retraits_ouverts} />
              <span><strong>Retraits en argent ouverts</strong><small>À cocher seulement après vérification des règles applicables en Côte d’Ivoire et du prestataire. Les envois restent manuels.</small></span>
            </label>
            <button className="btn btn-primaire">Enregistrer</button>
          </form>
        </section>
      )}

      {Array.isArray(config?.withdrawal_operators) && (
        <section className="tdb-panneau">
          <h3>Moyens de retrait</h3>
          <p className="tdb-note">Coche les opérateurs proposés pour les nouvelles demandes. Les demandes déjà envoyées et les comptes enregistrés restent inchangés.</p>
          <form action={enregistrerMoyensRetrait} className="parr-form">
            {Object.entries(OPERATEURS).map(([code, nom]) => (
              <label className="couv-case" key={code}>
                <input type="checkbox" name="withdrawal_operator" value={code} defaultChecked={config.withdrawal_operators.includes(code)} />
                <span>{nom}</span>
              </label>
            ))}
            <button className="btn btn-primaire">Enregistrer les moyens de retrait</button>
          </form>
        </section>
      )}

      <section className="tdb-panneau">
        <h3>Commissions et réduction par offre</h3>
        <p className="tdb-note">Si une commission fixe est indiquée (plus de 0), elle remplace le pourcentage. Le taux spécial d’un parrain passe avant tout.</p>
        {(taux ?? []).map((t) => (
          <form key={t.tier} action={enregistrerTauxOffre} className="parr-form">
            <input type="hidden" name="tier" value={t.tier} />
            <strong className="parr-offre">{{ standard: "Standard", premium: "Premium", special: "LEI Spécial" }[t.tier as string]}</strong>
            <label className="admin-field">
              <span>Commission (%)</span>
              <input name="commission_pct" type="number" step="0.5" min={0} max={90} defaultValue={Number(t.commission_pct)} />
            </label>
            <label className="admin-field">
              <span>ou commission fixe</span>
              <ChampMontant name="commission_fixed_xof" xof={t.commission_fixed_xof ?? null} taux={tauxDollar?.fcfa ?? null} libelle="ou commission fixe" />
            </label>
            {t.tier !== "special" && (
              <label className="admin-field">
                <span>Réduction invité (%)</span>
                <input name="invitee_discount_pct" type="number" step="0.5" min={0} max={50} defaultValue={Number(t.invitee_discount_pct)} />
              </label>
            )}
            <label className="admin-field"><span>Promotion (%), vide = aucune</span><input name="promo_pct" type="number" step="0.5" min={0} max={90} defaultValue={t.promo_pct ?? ""} /></label>
            <label className="admin-field"><span>Du</span><input name="promo_debut" type="date" defaultValue={t.promo_debut ?? ""} /></label>
            <label className="admin-field"><span>Au</span><input name="promo_fin" type="date" defaultValue={t.promo_fin ?? ""} /></label>
            <label className="couv-case">
              <input type="checkbox" name="eligible" defaultChecked={t.eligible} />
              <span><strong>Offre éligible</strong><small>Décochée : aucune commission sur cette offre.</small></span>
            </label>
            <button className="btn btn-primaire">Enregistrer</button>
          </form>
        ))}
      </section>

      <section className="tdb-panneau">
        <h3>Demandes de retrait</h3>
        {enAttente.length === 0 ? (
          <p className="tdb-vide">Aucune demande en attente.</p>
        ) : (
          <ul className="parr-retraits">
            {enAttente.map((r) => (
              <li key={r.id}>
                <div>
                  <strong>{nom(r.referrer_id)}</strong>
                  <span>Demandé le {quand(r.created_at)}</span>
                  <span>
                    {montant(r.amount_xof)} − frais {Number(r.fee_pct)} % ({montant(r.fee_xof)}) ={" "}
                    <b>{montant(r.net_xof)}, soit {enFcfa(r.net_xof)} à envoyer</b>
                  </span>
                  <span>
                    {OPERATEURS[r.operator] ?? r.operator} · {r.phone} · {r.holder_name}
                  </span>
                </div>
                <form action={traiterRetrait} className="parr-decision">
                  <input type="hidden" name="id" value={r.id} />
                  <input name="note" placeholder="Référence de l’envoi ou motif" maxLength={200} />
                  <button name="decision" value="paid" className="btn btn-primaire">Marquer comme payé</button>
                  <button name="decision" value="rejected" className="btn btn-verre">Refuser</button>
                </form>
              </li>
            ))}
          </ul>
        )}
        {traites.length > 0 && (
          <details className="parr-details">
            <summary>Retraits déjà traités ({traites.length})</summary>
            <ul>
              {traites.map((r) => (
                <li key={r.id}>
                  {quand(r.processed_at ?? r.created_at)} · {nom(r.referrer_id)} · {montant(r.net_xof)} net ·{" "}
                  <span className={`pay-badge ${r.status === "paid" ? "is-ok" : "is-echec"}`}>{r.status === "paid" ? "Payé" : "Refusé"}</span>
                  {r.note ? ` · ${r.note}` : ""}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className="tdb-panneau">
        <h3>Parrains</h3>
        {(parrains ?? []).length === 0 ? (
          <p className="tdb-vide">Personne n’a encore ouvert son espace « Inviter et gagner ».</p>
        ) : (
          <ul className="parr-liste">
            {(parrains ?? []).map((p) => {
              const s = soldes.get(p.user_id);
              return (
                <li key={p.user_id}>
                  <details>
                    <summary>
                      <strong>{nom(p.user_id)}</strong>
                      <code>{p.code}</code>
                      <span>{nbFilleuls(p.user_id)} invité{nbFilleuls(p.user_id) > 1 ? "s" : ""}</span>
                      <span>{s ? `Gagné ${montant(s.gagne)} · Solde ${montant(s.solde)}` : "—"}</span>
                      {p.custom_pct !== null && <span className="pay-badge is-attente">{Number(p.custom_pct)} % spécial</span>}
                      {!p.active && <span className="pay-badge is-echec">Suspendu</span>}
                    </summary>
                    <form action={modifierParrain} className="parr-form">
                      <input type="hidden" name="user_id" value={p.user_id} />
                      <label className="admin-field">
                        <span>Taux spécial (%) — vide = taux de l’offre</span>
                        <input name="custom_pct" type="number" step="0.5" min={0} max={90} defaultValue={p.custom_pct ?? ""} />
                      </label>
                      <label className="admin-field">
                        <span>Opérateur de retrait</span>
                        <select name="operator" defaultValue={p.payout_operator ?? ""}>
                          <option value="">Aucun</option>
                          {Object.entries(OPERATEURS).map(([v, n]) => (
                            <option key={v} value={v}>{n}</option>
                          ))}
                        </select>
                      </label>
                      <label className="admin-field">
                        <span>Numéro de retrait</span>
                        <input name="phone" defaultValue={p.payout_phone ?? ""} />
                      </label>
                      <label className="admin-field">
                        <span>Titulaire</span>
                        <input name="holder" defaultValue={p.payout_name ?? ""} />
                      </label>
                      <label className="couv-case">
                        <input type="checkbox" name="active" defaultChecked={p.active} />
                        <span><strong>Parrain actif</strong><small>Décoché : plus de nouvelles commissions ni de retraits.</small></span>
                      </label>
                      <button className="btn btn-primaire">Enregistrer</button>
                    </form>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="tdb-panneau">
        <h3>Commissions refusées</h3>
        {(refus ?? []).length === 0 ? <p className="tdb-vide">Aucune tentative refusée.</p> : (
          <ul>{(refus ?? []).map((r) => <li key={r.payment_id}>{quand(r.cree_le)} · {nom(r.referrer_id)} · paiement d’un membre de sa famille</li>)}</ul>
        )}
      </section>

      <section className="tdb-panneau">
        <h3>Dernières commissions</h3>
        {(commissions ?? []).length === 0 ? (
          <p className="tdb-vide">Aucune commission pour le moment.</p>
        ) : (
          <div className="pay-table-wrap">
            <table className="pay-table">
              <thead>
                <tr><th>Date</th><th>Parrain</th><th className="num">Paiement</th><th className="num">Commission</th><th>Statut</th><th><span className="sr-only">Action</span></th></tr>
              </thead>
              <tbody>
                {(commissions ?? []).map((c) => (
                  <tr key={c.id}>
                    <td>{quand(c.created_at)}</td>
                    <td>{nom(c.referrer_id)}</td>
                    <td className="num">{montant(c.base_xof)}</td>
                    <td className="num">{montant(c.amount_xof)}</td>
                    <td>
                      <span className={`pay-badge ${c.status === "cancelled" ? "is-echec" : new Date(c.available_at) > new Date() ? "is-attente" : "is-ok"}`}>
                        {c.status === "cancelled" ? "Annulée" : new Date(c.available_at) > new Date() ? "En attente" : "Disponible"}
                      </span>
                    </td>
                    <td>
                      {c.status === "valid" && (
                        <form action={annulerCommission}>
                          <input type="hidden" name="id" value={c.id} />
                          <button className="pay-reverifier">Annuler</button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
