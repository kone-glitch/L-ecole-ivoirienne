import Link from "next/link";
import { redirect } from "next/navigation";
import { Gift, Share2, Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { codeDuParrain, OPERATEURS, peutRecevoirArgent, soldeDuParrain } from "@/lib/parrainage";
import CopierLien from "./CopierLien";
import { convertirEnAbonnement, demanderRetrait, enregistrerCompteRetrait } from "./actions";
import "./parrainage.css";

const fcfa = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n)} FCFA`;
const DUREES: Record<string, string> = { jour: "1 jour", semaine: "1 semaine", mois: "1 mois", annee: "1 an" };
const OFFRES: Record<string, string> = { standard: "Standard", premium: "Premium" };

function gain(r: { commission_pct: number; commission_fixed_xof: number }, perso: number | null) {
  if (perso !== null) return `${perso} %`;
  if (r.commission_fixed_xof > 0) return fcfa(r.commission_fixed_xof);
  return `${Number(r.commission_pct)} %`;
}

export default async function EspaceParrain({
  role,
  ok,
  erreur,
}: {
  role: "student" | "parent";
  ok?: string;
  erreur?: string;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const admin = createAdminClient();
  const { data: profil } = await admin
    .from("profiles")
    .select("id, role, full_name, parent_id, phone")
    .eq("id", user.id)
    .maybeSingle();
  if (profil?.role !== role) redirect(role === "student" ? "/parent" : "/eleve");

  const { data: config } = await admin.from("referral_config").select("enabled, hold_days, min_payout_xof, withdrawal_fee_pct").eq("singleton", true).maybeSingle();
  if (!config?.enabled) {
    return (
      <main className="parrain">
        <header className="parrain-entete">
          <h1>Inviter et gagner</h1>
          <p>Le parrainage ouvre bientôt. Tu pourras inviter tes amis et gagner sur leurs abonnements.</p>
        </header>
      </main>
    );
  }

  const code = await codeDuParrain(profil.id, profil.full_name);
  const [{ data: parrain }, { data: reglages }, solde, { count: invites }, { data: commissions }, { data: plans }, { data: enfants }, { data: retraitEnCours }] =
    await Promise.all([
      admin.from("referrers").select("custom_pct, payout_operator, payout_phone, payout_name, active").eq("user_id", profil.id).single(),
      admin.from("referral_settings").select("tier, commission_pct, commission_fixed_xof, invitee_discount_pct").order("tier"),
      soldeDuParrain(profil.id),
      admin.from("profiles").select("id", { count: "exact", head: true }).eq("referred_by", profil.id),
      admin
        .from("referral_commissions")
        .select("id, amount_xof, status, available_at, created_at")
        .eq("referrer_id", profil.id)
        .order("created_at", { ascending: false })
        .limit(10),
      admin.from("plans").select("id, tier, period, price_xof").eq("active", true).in("tier", ["standard", "premium"]).order("price_xof"),
      role === "parent"
        ? admin.from("profiles").select("id, full_name").eq("parent_id", profil.id).eq("role", "student")
        : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
      admin
        .from("referral_withdrawals")
        .select("amount_xof, net_xof, operator")
        .eq("referrer_id", profil.id)
        .eq("status", "requested")
        .maybeSingle(),
    ]);
  const compteComplet = Boolean(parrain?.payout_operator && parrain?.payout_phone && parrain?.payout_name);

  const site = process.env.SITE_URL || "https://l-ecole-ivoirienne.vercel.app";
  const lienEleve = `${site}/inscription-eleve?ref=${code}`;
  const lienParent = `${site}/inscription?ref=${code}`;
  const reduction = Math.max(0, ...(reglages ?? []).map((r) => Number(r.invitee_discount_pct)));
  const message = encodeURIComponent(
    `Je révise le BEPC et le BAC avec L’École Ivoirienne : un tuteur qui explique pas à pas, des cours et des annales.` +
      (reduction > 0 ? ` Avec mon lien tu as ${reduction} % de réduction :` : " Inscris-toi avec mon lien :") +
      ` ${lienEleve}`,
  );
  const argentPossible = peutRecevoirArgent(profil);
  const plansConvertibles = (plans ?? []).filter((p) => p.price_xof <= solde.solde);
  const perso = parrain?.custom_pct === null || parrain?.custom_pct === undefined ? null : Number(parrain.custom_pct);

  return (
    <main className="parrain">
      <header className="parrain-entete">
        <p className="parrain-surtitre"><Gift size={16} aria-hidden="true" /> PARRAINAGE</p>
        <h1>Inviter et gagner</h1>
        <p>
          Partage ton lien. À chaque paiement d’un ami inscrit avec ton lien, tu gagnes une commission
          {reduction > 0 ? `, et lui a ${reduction} % de réduction` : ""}.
        </p>
      </header>

      {ok && <p className="parrain-ok" role="status">{ok}</p>}
      {erreur && <p className="parrain-erreur" role="alert">{erreur}</p>}
      {!parrain?.active && (
        <p className="parrain-erreur" role="alert">Ton parrainage est suspendu. Contacte L’École Ivoirienne.</p>
      )}

      <section className="parrain-carte parrain-lien">
        <h2><Share2 size={18} aria-hidden="true" /> Ton lien d’invitation</h2>
        <p className="parrain-code">Code : <strong>{code}</strong></p>
        <CopierLien lien={lienEleve} libelle="Lien pour un élève" />
        <CopierLien lien={lienParent} libelle="Lien pour un parent" />
        <a className="parrain-whatsapp" href={`https://wa.me/?text=${message}`} target="_blank" rel="noopener noreferrer">
          Partager sur WhatsApp
        </a>
        <ul className="parrain-taux">
          {(reglages ?? []).map((r) => (
            <li key={r.tier}>
              <span>{OFFRES[r.tier] ?? r.tier}</span>
              <strong>{gain(r, perso)}</strong>
              <small>par paiement</small>
            </li>
          ))}
        </ul>
      </section>

      <section className="parrain-grille" aria-label="Tes gains">
        <div className="parrain-chiffre"><span>Amis inscrits</span><strong>{invites ?? 0}</strong></div>
        <div className="parrain-chiffre"><span>En attente ({config.hold_days} j)</span><strong>{fcfa(solde.attente)}</strong></div>
        <div className="parrain-chiffre is-fort"><span>Disponible</span><strong>{fcfa(Math.max(0, solde.solde))}</strong></div>
        <div className="parrain-chiffre"><span>Déjà reçu</span><strong>{fcfa(solde.verse)}</strong>{solde.reserve > 0 && <small>{fcfa(solde.reserve)} en cours de retrait</small>}</div>
      </section>

      <section className="parrain-carte">
        <h2><Wallet size={18} aria-hidden="true" /> Retirer en argent</h2>
        {!argentPossible ? (
          <p className="parrain-note">
            Le retrait en argent est possible uniquement avec un compte parent rattaché. Tu peux convertir ton solde en
            abonnement ci-dessous.
          </p>
        ) : (
          <>
            <form action={enregistrerCompteRetrait} className="parrain-form">
              <p className="parrain-sous-titre">Ton compte de retrait</p>
              <div className="parrain-ligne">
                <label className="parrain-champ">
                  <span>Opérateur</span>
                  <select name="operator" defaultValue={parrain?.payout_operator ?? ""} required>
                    <option value="" disabled>Choisir</option>
                    {Object.entries(OPERATEURS).map(([v, n]) => (
                      <option key={v} value={v}>{n}</option>
                    ))}
                  </select>
                </label>
                <label className="parrain-champ">
                  <span>Numéro</span>
                  <input name="phone" inputMode="tel" required defaultValue={parrain?.payout_phone ?? profil.phone ?? ""} placeholder="07 00 00 00 00" />
                </label>
              </div>
              <label className="parrain-champ">
                <span>Nom du titulaire</span>
                <input name="holder" required defaultValue={parrain?.payout_name ?? profil.full_name ?? ""} />
              </label>
              <button className="parrain-bouton parrain-bouton-clair">Enregistrer le compte</button>
            </form>

            {retraitEnCours ? (
              <p className="parrain-ok">
                Retrait en cours : {fcfa(retraitEnCours.amount_xof)} demandés, {fcfa(retraitEnCours.net_xof)} seront envoyés
                sur {OPERATEURS[retraitEnCours.operator] ?? retraitEnCours.operator}.
              </p>
            ) : compteComplet ? (
              <form action={demanderRetrait} className="parrain-form">
                <p className="parrain-sous-titre">Demander un retrait</p>
                <label className="parrain-champ">
                  <span>Montant (minimum {fcfa(config.min_payout_xof)})</span>
                  <input
                    name="amount"
                    type="number"
                    inputMode="numeric"
                    min={config.min_payout_xof}
                    max={Math.max(0, solde.solde)}
                    defaultValue={Math.max(0, solde.solde)}
                    required
                  />
                </label>
                <p className="parrain-note">
                  Frais de retrait : {Number(config.withdrawal_fee_pct)} %. Sur {fcfa(Math.max(0, solde.solde))}, tu reçois{" "}
                  <strong>{fcfa(Math.max(0, solde.solde) - Math.ceil((Math.max(0, solde.solde) * Number(config.withdrawal_fee_pct)) / 100))}</strong>.
                </p>
                <button className="parrain-bouton" disabled={solde.solde < config.min_payout_xof}>
                  Demander le retrait
                </button>
              </form>
            ) : (
              <p className="parrain-note">Enregistre ton compte de retrait pour pouvoir retirer.</p>
            )}
          </>
        )}
      </section>

      <section className="parrain-carte">
        <h2>Convertir en abonnement</h2>
        {plansConvertibles.length === 0 ? (
          <p className="parrain-note">
            Ton solde disponible ({fcfa(Math.max(0, solde.solde))}) ne couvre encore aucune offre.
            La moins chère coûte {fcfa(plans?.[0]?.price_xof ?? 0)}.
          </p>
        ) : (
          <form action={convertirEnAbonnement} className="parrain-form">
            <label className="parrain-champ">
              <span>Offre</span>
              <select name="plan_id" required>
                {plansConvertibles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {OFFRES[p.tier]} · {DUREES[p.period] ?? p.period} — {fcfa(p.price_xof)}
                  </option>
                ))}
              </select>
            </label>
            {role === "parent" && (
              <label className="parrain-champ">
                <span>Pour</span>
                <select name="student_id" required>
                  {(enfants ?? []).map((e) => (
                    <option key={e.id} value={e.id}>{e.full_name}</option>
                  ))}
                </select>
              </label>
            )}
            <button className="parrain-bouton">Activer avec mon solde</button>
          </form>
        )}
      </section>

      <section className="parrain-carte">
        <h2>Dernières commissions</h2>
        {(commissions ?? []).length === 0 ? (
          <p className="parrain-note">Pas encore de commission. Partage ton lien pour commencer.</p>
        ) : (
          <ul className="parrain-liste">
            {(commissions ?? []).map((c) => (
              <li key={c.id}>
                <span>{new Date(c.created_at).toLocaleDateString("fr-FR")}</span>
                <strong>{fcfa(c.amount_xof)}</strong>
                <em>
                  {c.status === "cancelled"
                    ? "Annulée"
                    : new Date(c.available_at) > new Date()
                      ? `Disponible le ${new Date(c.available_at).toLocaleDateString("fr-FR")}`
                      : "Disponible"}
                </em>
              </li>
            ))}
          </ul>
        )}
        <p className="parrain-note">
          Les commissions sont calculées sur les paiements confirmés. Les inscriptions d’une même famille ne comptent pas.{" "}
          <Link href={role === "student" ? "/eleve/offres" : "/parent/offres"}>Voir les offres</Link>
        </p>
      </section>
    </main>
  );
}
