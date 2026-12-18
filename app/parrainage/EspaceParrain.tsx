import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowDownToLine, CreditCard, Gift, History, Share2, Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { codeDuParrain, OPERATEURS, peutRecevoirArgent, soldeDuParrain } from "@/lib/parrainage";
import { aliasFilleul, etatInvitation, statutRetrait } from "@/lib/parrainage-affichage";
import CopierLien from "./CopierLien";
import { convertirEnAbonnement, demanderRetrait, enregistrerCompteRetrait, rendreSoldeReserve } from "./actions";
import "./parrainage.css";

const fcfa = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n)} FCFA`;
const DUREES: Record<string, string> = { jour: "1 jour", semaine: "1 semaine", mois: "1 mois", annee: "1 an" };
const OFFRES: Record<string, string> = { standard: "Standard", premium: "Premium", special: "LEI Spécial" };

function gain(
  r: { commission_pct: number; commission_fixed_xof: number; promo_pct: number | null; promo_debut: string | null; promo_fin: string | null },
  perso: number | null,
) {
  if (perso !== null) return `${perso} %`;
  const jour = new Date().toISOString().slice(0, 10);
  if (r.promo_debut && r.promo_fin && r.promo_debut <= jour && jour <= r.promo_fin) return `${Number(r.promo_pct)} %`;
  if (r.commission_fixed_xof > 0) return fcfa(r.commission_fixed_xof);
  return `${Number(r.commission_pct)} %`;
}

export default async function EspaceParrain({
  role: attendu,
  ok,
  erreur,
}: {
  /** Absent : espace candidat, ouvert aux comptes élève et parent. */
  role?: "student" | "parent";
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
    .select("id, role, full_name, parent_id, phone, level_id")
    .eq("id", user.id)
    .maybeSingle();
  if (!profil || (profil.role !== "student" && profil.role !== "parent")) redirect("/connexion");
  const role: "student" | "parent" = profil.role;
  if (attendu && attendu !== role) redirect(attendu === "student" ? "/parent" : "/eleve");
  const candidat = !attendu;
  // Sans classe, un abonnement scolaire ne servirait à rien : le solde sert à LEI Spécial.
  const conversionScolaire = !candidat || role === "parent" || Boolean(profil.level_id);
  const champEspace = candidat ? <input type="hidden" name="espace" value="candidat" /> : null;

  const { data: config } = await admin.from("referral_config").select("enabled, hold_days, min_payout_xof, max_payout_xof, withdrawal_fee_pct, retraits_ouverts").eq("singleton", true).maybeSingle();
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
  const [{ data: parrain }, { data: reglages }, solde, { count: invites, data: invitesRecents }, { data: commissions }, { data: plans }, { data: enfants }, { data: retraitEnCours }, { data: versements }, { data: retraits }, { data: reserves }] =
    await Promise.all([
      admin.from("referrers").select("custom_pct, payout_operator, payout_phone, payout_name, active").eq("user_id", profil.id).single(),
      admin.from("referral_settings").select("tier, commission_pct, commission_fixed_xof, invitee_discount_pct, promo_pct, promo_debut, promo_fin").eq("eligible", true).order("tier"),
      soldeDuParrain(profil.id),
      admin.from("profiles").select("id, created_at", { count: "exact" }).eq("referred_by", profil.id).order("created_at", { ascending: false }).limit(20),
      admin
        .from("referral_commissions")
        .select("id, referred_id, amount_xof, status, available_at, created_at")
        .eq("referrer_id", profil.id)
        .eq("status", "valid")
        .order("created_at", { ascending: false })
        .limit(30),
      admin.from("plans").select("id, tier, period, price_xof").eq("active", true).in("tier", ["standard", "premium"]).order("price_xof"),
      role === "parent"
        ? admin.from("profiles").select("id, full_name").eq("parent_id", profil.id).eq("role", "student")
        : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
      admin
        .from("referral_withdrawals")
        .select("amount_xof, net_xof, operator, created_at")
        .eq("referrer_id", profil.id)
        .eq("status", "requested")
        .maybeSingle(),
      admin
        .from("referral_payouts")
        .select("id, mode, amount_xof, created_at, annule_le")
        .eq("referrer_id", profil.id)
        .order("created_at", { ascending: false })
        .limit(30),
      admin
        .from("referral_withdrawals")
        .select("id, amount_xof, operator, status, created_at")
        .eq("referrer_id", profil.id)
        .order("created_at", { ascending: false })
        .limit(30),
      admin.from("payments").select("id, credit_xof").eq("parent_id", profil.id).eq("status", "pending").gt("credit_xof", 0),
    ]);
  const { data: moyensRetrait } = config.retraits_ouverts
    ? await admin.from("referral_config").select("withdrawal_operators").eq("singleton", true).maybeSingle()
    : { data: null };
  const operateursDisponibles = Object.entries(OPERATEURS).filter(([code]) => moyensRetrait?.withdrawal_operators?.includes(code));
  const compteDisponible = operateursDisponibles.some(([code]) => code === parrain?.payout_operator);
  const compteComplet = Boolean(parrain?.payout_operator && parrain?.payout_phone && parrain?.payout_name);

  const site = process.env.SITE_URL || "https://ecoleivoirienne.online";
  const lienEleve = `${site}/inscription-eleve?ref=${code}`;
  const lienParent = `${site}/inscription?ref=${code}`;
  const lienCandidat = `${site}/concours?ref=${code}`;
  const enReserve = (reserves ?? []).reduce((t, r) => t + r.credit_xof, 0);
  const reduction = Math.max(0, ...(reglages ?? []).map((r) => Number(r.invitee_discount_pct)));
  const messageBase = "Je révise le BEPC et le BAC avec L’École Ivoirienne : un tuteur qui explique pas à pas.";
  const mentionReduction = reduction > 0
    ? " Avec mon lien, tu peux bénéficier d’une réduction allant jusqu’à " + reduction + " % :"
    : " Inscris-toi avec mon lien :";
  const messageEleve = messageBase + mentionReduction;
  const messageParent = "Je te recommande L’École Ivoirienne pour accompagner les révisions de ton enfant." + mentionReduction;
  const argentPossible = peutRecevoirArgent(profil);
  const plansConvertibles = (plans ?? []).filter((p) => p.price_xof <= solde.solde);
  const retirable = Math.min(Math.max(0, solde.solde), config.max_payout_xof ?? Infinity);
  const totalGagne = solde.disponible;
  const maintenant = Date.now();
  const invitesIds = (invitesRecents ?? []).map((i) => i.id);
  // Une ancienne commission validée doit pouvoir reconnaître l'inscription, indépendamment du relevé des 30 derniers mouvements.
  const { data: commissionsDesInvites } = invitesIds.length
    ? await admin.from("referral_commissions").select("referred_id, amount_xof, status, available_at")
        .eq("referrer_id", profil.id).eq("status","valid").in("referred_id", invitesIds).order("created_at", {ascending:false}).limit(300)
    : { data: [] };
  const commissionParInvite = new Map<string, NonNullable<typeof commissionsDesInvites>[number]>();
  for (const commission of commissionsDesInvites ?? [])
    if (commission.referred_id && !commissionParInvite.has(commission.referred_id)) commissionParInvite.set(commission.referred_id, commission);
  type Mouvement = { cle: string; date: string; libelle: string; detail: string; montant: number; neutre?: boolean; barre?: boolean };
  const releve: Mouvement[] = [
    ...(commissions ?? []).filter((c) => etatInvitation(c, maintenant).montant !== null).map((c) => ({
      cle: `c${c.id}`,
      date: c.created_at,
      libelle: "Commission",
      detail: c.referred_id ? aliasFilleul(profil.id, c.referred_id) : "Paiement confirmé",
      montant: c.amount_xof,
    })),
    ...(versements ?? []).map((v) => ({
      cle: `v${v.id}`,
      date: v.created_at,
      libelle: v.mode === "credit" ? "Converti en abonnement" : "Retrait envoyé",
      detail: v.annule_le ? "Annulé, montant rendu" : v.mode === "credit" ? "Payé avec ton solde" : "Envoyé sur ton compte de retrait",
      montant: -v.amount_xof,
      neutre: Boolean(v.annule_le),
      barre: Boolean(v.annule_le),
    })),

  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 30);
  const perso = parrain?.custom_pct === null || parrain?.custom_pct === undefined ? null : Number(parrain.custom_pct);

  return (
    <main className="parrain">
      <header className="parrain-entete">
        <p className="parrain-surtitre"><Gift size={16} aria-hidden="true" /> PARRAINAGE</p>
        <h1>Mon portefeuille de parrainage</h1>
        <p>Suis tes gains, partage ton lien et retrouve tes demandes de retrait.</p>
      </header>

      {ok && <p className="parrain-ok" role="status">{ok}</p>}
      {erreur && <p className="parrain-erreur" role="alert">{erreur}</p>}
      {!parrain?.active && (
        <p className="parrain-erreur" role="alert">Ton parrainage est suspendu. Contacte L’École Ivoirienne.</p>
      )}

      <section className="parrain-carte parrain-compte" aria-labelledby="parrain-compte-titre">
        <h2 id="parrain-compte-titre"><Wallet size={18} aria-hidden="true" /> Mon solde</h2>
        <p className="parrain-compte-aide">Ton solde disponible peut servir à payer un abonnement.</p>
        <div className="parrain-compte-solde">
          <span>Solde disponible</span>
          <strong>{fcfa(Math.max(0, solde.solde))}</strong>
          {retraitEnCours && <small>{fcfa(retraitEnCours.amount_xof)} réservés pour ton retrait en cours</small>}
        </div>
        <nav className="parrain-raccourcis" aria-label="Actions du portefeuille">
          <a href="#parrain-retrait" className="parrain-bouton parrain-raccourci-principal">
            <ArrowDownToLine size={17} aria-hidden="true" />
            {retraitEnCours ? "Suivre mon retrait" : compteComplet && config.retraits_ouverts && argentPossible ? "Demander un retrait" : "Voir les retraits"}
          </a>
          <a href="#parrain-abonnement" className="parrain-bouton parrain-bouton-clair">
            <CreditCard size={17} aria-hidden="true" /> Payer un abonnement
          </a>
          <a href="#parrain-historique" className="parrain-bouton parrain-bouton-clair">
            <History size={17} aria-hidden="true" /> Historique des gains
          </a>
        </nav>
        {enReserve > 0 && (
          <form action={rendreSoldeReserve} className="parrain-form">
            {champEspace}
            <button className="parrain-bouton parrain-bouton-clair">Abandonner ce paiement et récupérer mon solde</button>
          </form>
        )}
        <div className="parrain-grille">
          <div className="parrain-chiffre"><span>Total gagné</span><strong>{fcfa(totalGagne)}</strong></div>
          <div className="parrain-chiffre"><span>Déjà utilisé</span><strong>{fcfa(solde.verse)}</strong></div>
          <div className="parrain-chiffre"><span>Amis inscrits</span><strong>{invites ?? 0}</strong></div>
        </div>
      </section>

      <section id="parrain-retrait" className="parrain-carte parrain-ancre" aria-labelledby="parrain-retrait-titre">
        <h2 id="parrain-retrait-titre"><ArrowDownToLine size={18} aria-hidden="true" /> Retraits</h2>
        {!config.retraits_ouverts ? (
          <p className="parrain-note">
            Les retraits en argent ne sont pas ouverts pour le moment. Ton solde reste utilisable pour payer un abonnement.
          </p>
        ) : !argentPossible ? (
          <p className="parrain-note">
            Le retrait en argent est possible uniquement avec un compte parent rattaché. Tu peux convertir ton solde en
            abonnement ci-dessous.
          </p>
        ) : (
          <>
            {!operateursDisponibles.length && <p className="parrain-note">Aucun moyen de retrait n’est disponible pour le moment.</p>}
            {operateursDisponibles.length > 0 && (
            <form action={enregistrerCompteRetrait} className="parrain-form">
              {champEspace}
              <p className="parrain-sous-titre">Ton compte de retrait</p>
              <div className="parrain-ligne">
                <label className="parrain-champ">
                  <span>Opérateur</span>
                  <select name="operator" defaultValue={compteDisponible ? parrain?.payout_operator ?? "" : ""} required>
                    <option value="" disabled>Choisir</option>
                    {operateursDisponibles.map(([v, n]) => (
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
            )}

            {retraitEnCours ? (
              <p className="parrain-ok">
                Retrait en cours : {fcfa(retraitEnCours.amount_xof)} demandés, {fcfa(retraitEnCours.net_xof)} seront envoyés
                sur {OPERATEURS[retraitEnCours.operator] ?? retraitEnCours.operator}.
              </p>
            ) : compteComplet && compteDisponible ? (
              <form action={demanderRetrait} className="parrain-form">
                {champEspace}
                <p className="parrain-sous-titre">Demander un retrait</p>
                <label className="parrain-champ">
                  <span>Montant (minimum {fcfa(config.min_payout_xof)}{config.max_payout_xof ? `, maximum ${fcfa(config.max_payout_xof)}` : ""})</span>
                  <input
                    name="amount"
                    type="number"
                    inputMode="numeric"
                    min={config.min_payout_xof}
                    max={retirable}
                    defaultValue={retirable}
                    required
                  />
                </label>
                <p className="parrain-note">
                  Frais de retrait : {Number(config.withdrawal_fee_pct)} %. Sur {fcfa(retirable)}, tu reçois{" "}
                  <strong>{fcfa(retirable - Math.ceil((retirable * Number(config.withdrawal_fee_pct)) / 100))}</strong>.
                </p>
                <button className="parrain-bouton" disabled={solde.solde < config.min_payout_xof}>
                  Demander le retrait
                </button>
              </form>
            ) : operateursDisponibles.length ? (
              <p className="parrain-note">{compteComplet ? "Ton opérateur enregistré n’est plus disponible. Choisis un autre moyen de retrait." : "Enregistre ton compte de retrait pour pouvoir retirer."}</p>
            ) : null}
          </>
        )}
      </section>

      <section id="parrain-abonnement" className="parrain-carte parrain-ancre" aria-labelledby="parrain-abonnement-titre">
        <h2 id="parrain-abonnement-titre"><CreditCard size={18} aria-hidden="true" /> Payer un abonnement avec mon solde</h2>
        {candidat || role === "student" ? (
          <p className="parrain-note">
            Ton solde peut payer ou compléter un abonnement ouvert à la vente. <Link href={candidat ? "/candidat/abonnements" : "/eleve/special"}>Voir mes abonnements</Link>
          </p>
        ) : null}
        {!conversionScolaire ? null : plansConvertibles.length === 0 ? (
          <p className="parrain-note">
            Ton solde disponible ({fcfa(Math.max(0, solde.solde))}) ne couvre encore aucune offre.
            La moins chère coûte {fcfa(plans?.[0]?.price_xof ?? 0)}.
          </p>
        ) : (
          <form action={convertirEnAbonnement} className="parrain-form">
            {champEspace}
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

      <section id="parrain-historique" className="parrain-carte parrain-ancre" aria-labelledby="parrain-historique-titre">
        <h2 id="parrain-historique-titre"><History size={18} aria-hidden="true" /> Activité du portefeuille</h2>
        {releve.length === 0 ? (
          <p className="parrain-note">Aucun mouvement pour l’instant. Partage ton lien pour gagner ta première commission.</p>
        ) : (
          <ul className="parrain-liste parrain-releve">
            {releve.map((m) => (
              <li key={m.cle}>
                <time dateTime={m.date}>{new Date(m.date).toLocaleDateString("fr-FR")}</time>
                <div>
                  <b>{m.libelle}</b>
                  <em>{m.detail}</em>
                </div>
                <strong className={m.barre ? "is-neutre is-barre" : m.neutre ? "is-neutre" : m.montant < 0 ? "is-sortie" : "is-entree"}>
                  {m.neutre ? "" : m.montant < 0 ? "− " : "+ "}
                  {fcfa(Math.abs(m.montant))}
                </strong>
              </li>
            ))}
          </ul>
        )}
        <p className="parrain-note">
          Les commissions sont calculées sur les paiements confirmés. Les inscriptions d’une même famille ne comptent pas.{" "}
          {conversionScolaire && <Link href={role === "student" ? "/eleve/offres" : "/parent/offres"}>Voir les offres</Link>}
        </p>
      </section>
      <section className="parrain-carte" aria-labelledby="parrain-historique-retraits-titre">
        <h2 id="parrain-historique-retraits-titre"><ArrowDownToLine size={18} aria-hidden="true" /> Historique des retraits</h2>
        {retraits?.length ? (
          <ul className="parrain-liste parrain-releve">
            {retraits.map((r) => {
              const etat = statutRetrait(r.status);
              return (
                <li key={r.id}>
                  <time dateTime={r.created_at}>{new Date(r.created_at).toLocaleDateString("fr-FR", { timeZone: "Africa/Abidjan" })}</time>
                  <div><b>{etat.libelle}</b><em>{OPERATEURS[r.operator] ?? "Mobile Money"} · {etat.detail}</em></div>
                  <strong>{fcfa(r.amount_xof)}</strong>
                </li>
              );
            })}
          </ul>
        ) : <p className="parrain-note">Tu n’as pas encore demandé de retrait.</p>}
      </section>
      <section className="parrain-carte" aria-labelledby="parrain-filleuls-titre">
        <h2 id="parrain-filleuls-titre"><Gift size={18} aria-hidden="true" /> Inscriptions via mon lien</h2>
        {(invitesRecents ?? []).length ? <ul className="parrain-liste parrain-releve">
          {(invitesRecents ?? []).map((invite) => {
            const etat = etatInvitation(commissionParInvite.get(invite.id), maintenant);
            return <li key={invite.id}>
              <time dateTime={invite.created_at}>{new Date(invite.created_at).toLocaleDateString("fr-FR", {timeZone:"Africa/Abidjan"})}</time>
              <div><b>{aliasFilleul(profil.id, invite.id)}</b><em>{etat.libelle}</em></div>
              {etat.montant != null ? <strong className="is-entree">+ {fcfa(etat.montant)}</strong> : null}
            </li>;
          })}
        </ul> : <p className="parrain-note">Aucune inscription via ton lien pour l’instant.</p>}
      </section>
      <section className="parrain-carte parrain-lien">
        <h2><Share2 size={18} aria-hidden="true" /> Partager mon lien</h2>
        <p className="parrain-lien-aide">Utilise le lien correspondant au compte que ton proche veut créer.</p>
        <p className="parrain-code">Code : <strong>{code}</strong></p>
        <div className="parrain-destinations">
          <CopierLien
            lien={lienEleve}
            libelle="Inviter un élève"
            description="Il créera directement son compte élève."
            message={messageEleve}
          />
          <CopierLien
            lien={lienParent}
            libelle="Inviter un parent"
            description="Il créera un compte parent pour suivre son enfant."
            message={messageParent}
          />
          <CopierLien
            lien={lienCandidat}
            libelle="Inviter un candidat"
            description="Il choisira son concours et créera son espace de préparation."
            message={"Prépare ton concours avec L’École Ivoirienne." + mentionReduction}
          />
        </div>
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

      <section className="parrain-carte parrain-parcours" aria-labelledby="parrain-comment-title">
        <h2 id="parrain-comment-title">Comment ça marche ?</h2>
        <ol className="parrain-etapes">
          <li><span>1</span><div><strong>Ton proche ouvre le lien</strong><p>Le code est conservé pendant 30 jours sur son appareil.</p></div></li>
          <li><span>2</span><div><strong>Il crée son compte</strong><p>Son inscription est alors rattachée à ton invitation.</p></div></li>
          <li><span>3</span><div><strong>Il règle un abonnement</strong><p>Une inscription gratuite ne rapporte rien. Après un paiement confirmé et validé, le gain apparaît quand il rejoint ton solde disponible.</p></div></li>
        </ol>
      </section>

    </main>
  );
}
