import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Clock3, Gift, Wallet } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { codeDuParrain, soldeDuParrain } from "@/lib/parrainage";

type Filleul = { id: string; full_name: string | null; created_at: string };
type CommissionResume = { referred_id: string | null; status: "valid" | "cancelled"; amount_xof: number; available_at: string; created_at: string };
const fcfa = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n)} FCFA`;
const initiales = (nom: string | null) => (nom || "Filleul").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((mot) => mot.charAt(0).toLocaleUpperCase("fr-FR")).join("") || "F";

function etatFilleul(commission: CommissionResume | undefined, maintenant: number) {
  if (!commission) return { libelle: "Inscrit · abonnement à venir", classe: "is-inscrit" };
  if (commission.status === "cancelled") return { libelle: "Commission annulée", classe: "is-annule" };
  if (new Date(commission.available_at).getTime() > maintenant) return { libelle: "Paiement confirmé · en attente", classe: "is-attente" };
  return { libelle: `Commission disponible · ${fcfa(Number(commission.amount_xof))}`, classe: "is-disponible" };
}

export default async function CarteParrainage({ userId, nom, href }: { userId: string; nom: string | null | undefined; href: string }) {
  const admin = createAdminClient();
  const { data: config } = await admin.from("referral_config").select("enabled").eq("singleton", true).maybeSingle();
  if (config && !config.enabled) {
    return <section className="parrainage-accueil is-desactive" aria-labelledby="parrainage-accueil-titre"><div className="parrainage-accueil-titre"><span className="parrainage-accueil-icone" aria-hidden="true"><Gift size={18} /></span><div><p className="parrainage-accueil-surtitre">PARRAINAGE</p><h2 id="parrainage-accueil-titre">Invite et gagne</h2></div></div><p className="parrainage-accueil-vide">Le parrainage ouvre bientôt. Tu pourras inviter tes proches et suivre tes récompenses ici.</p></section>;
  }
  if (!config) return null;
  const [{ data: referrer }, { data: filleuls, count }, solde] = await Promise.all([
    admin.from("referrers").select("code, active").eq("user_id", userId).maybeSingle(),
    admin.from("profiles").select("id, full_name, created_at", { count: "exact" }).eq("referred_by", userId).order("created_at", { ascending: false }).limit(5),
    soldeDuParrain(userId),
  ]);
  let code = referrer?.code ?? null;
  if (!code) { try { code = await codeDuParrain(userId, nom ?? null); } catch { code = null; } }
  const profils = (filleuls ?? []) as Filleul[];
  const ids = profils.map((filleul) => filleul.id);
  const { data: commissions } = ids.length ? await admin.from("referral_commissions").select("referred_id, status, amount_xof, available_at, created_at").in("referred_id", ids).order("created_at", { ascending: false }) : { data: [] as CommissionResume[] };
  const commissionParFilleul = new Map<string, CommissionResume>();
  for (const commission of (commissions ?? []) as CommissionResume[]) if (commission.referred_id && !commissionParFilleul.has(commission.referred_id)) commissionParFilleul.set(commission.referred_id, commission);
  const maintenant = Date.now();
  return (
    <section className="parrainage-accueil" aria-labelledby="parrainage-accueil-titre">
      <div className="parrainage-accueil-entete"><div className="parrainage-accueil-titre"><span className="parrainage-accueil-icone" aria-hidden="true"><Gift size={18} /></span><div><p className="parrainage-accueil-surtitre">PARRAINAGE</p><h2 id="parrainage-accueil-titre">Invite et gagne</h2></div></div><Link href={href} className="parrainage-accueil-lien">Ouvrir mon portefeuille <ArrowRight size={16} aria-hidden="true" /></Link></div>
      <div className="parrainage-accueil-resume"><div><p>Partage ton code à un proche. Sa commission apparaîtra après la confirmation de son paiement.</p>{code ? <p className="parrainage-accueil-code"><span>Ton code</span><code>{code}</code></p> : <p className="parrainage-accueil-note">Ton code sera créé dans l’espace parrainage.</p>}</div><Link href={href} className="parrainage-accueil-solde"><Wallet size={17} aria-hidden="true" /><span>Solde disponible<strong>{fcfa(Math.max(0, solde.solde))}</strong>{solde.attente > 0 && <small>{fcfa(solde.attente)} en attente</small>}</span></Link></div>
      <div className="parrainage-accueil-liste-entete"><h3>Mes filleuls</h3><span>{count ?? profils.length}</span></div>
      {profils.length === 0 ? <p className="parrainage-accueil-vide">Aucun filleul pour le moment. Partage ton lien pour commencer.</p> : <ul className="parrainage-accueil-liste">{profils.map((filleul) => { const etat = etatFilleul(commissionParFilleul.get(filleul.id), maintenant); return <li key={filleul.id}><span className="parrainage-accueil-avatar" aria-hidden="true"><Image src="/avatars/filleul.svg" alt="" width={96} height={96} /><span className="sr-only">{initiales(filleul.full_name)}</span></span><div><strong>{filleul.full_name || "Filleul"}</strong><small>Inscrit le {new Date(filleul.created_at).toLocaleDateString("fr-FR")}</small></div><span className={`parrainage-accueil-etat ${etat.classe}`}>{etat.classe === "is-attente" ? <Clock3 size={13} aria-hidden="true" /> : null}{etat.libelle}</span></li>; })}</ul>}
    </section>
  );
}

