import { enDollars } from "@/lib/dollars";
import { tauxDuJour } from "@/lib/taux-dollar";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  BrainCircuit,
  CalendarClock,
  CircleDollarSign,
  Database,
  Eye,
  Target,
  TrendingUp,
  UserPlus,
  UsersRound,
} from "lucide-react";
import { getAdminContext } from "@/lib/admin-access";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { createAdminClient } from "@/lib/supabase/admin";

// Toujours des chiffres du moment : jamais de cache pour le tableau de bord
export const dynamic = "force-dynamic";

const OBJECTIF_PAYANTS = 50;
const BASE_MAX_MO = 500; // offre gratuite Supabase
const STOCKAGE_MAX_MO = 1024; // offre gratuite Supabase

const JOUR = 86_400_000;
const nombre = (n: number) => new Intl.NumberFormat("fr-FR").format(n);
const mo = (octets: number) => octets / 1_048_576;
const pourcent = (part: number, total: number) => (total > 0 ? Math.min(100, Math.round((part / total) * 100)) : 0);

function Indicateur({
  icone: Icone,
  titre,
  valeur,
  aide,
  ton = "neutre",
}: {
  icone: typeof Target;
  titre: string;
  valeur: string;
  aide?: string;
  ton?: "neutre" | "vente" | "alerte";
}) {
  return (
    <div className={`tdb-carte tdb-${ton}`}>
      <span className="tdb-carte-icone" aria-hidden="true"><Icone size={19} /></span>
      <p className="tdb-carte-titre">{titre}</p>
      <p className="tdb-carte-valeur">{valeur}</p>
      {aide && <p className="tdb-carte-aide">{aide}</p>}
    </div>
  );
}

function Jauge({ titre, valeur, max, unite }: { titre: string; valeur: number; max: number; unite: string }) {
  const p = pourcent(valeur, max);
  return (
    <div className="tdb-jauge">
      <div className="tdb-jauge-entete">
        <span>{titre}</span>
        <strong>{valeur.toFixed(valeur < 10 ? 1 : 0)} / {max} {unite}</strong>
      </div>
      <div className="tdb-jauge-piste" role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={valeur} aria-label={titre}>
        <div className={`tdb-jauge-barre ${p >= 80 ? "is-haute" : ""}`} style={{ width: `${Math.max(p, 1)}%` }} />
      </div>
    </div>
  );
}

export default async function TableauDeBord() {
  const acces = await getAdminContext();
  const voitChiffres = acces.isPrincipal || hasAdminPermission(acces.permissions, "stats:read");

  if (!voitChiffres) {
    // Pas d'accès aux chiffres : on ouvre directement la première rubrique autorisée
    const premiere: [Parameters<typeof hasAdminPermission>[1], string][] = [
      ["content:manage", "/admin/bibliotheque"],
      ["knowledge:manage", "/admin/connaissances"],
      ["conversations:read", "/admin/conversations"],
      ["users:read", "/admin/utilisateurs"],
      ["families:read", "/admin/familles"],
      ["reviews:manage", "/admin/avis"],
    ];
    const cible = premiere.find(([permission]) => hasAdminPermission(acces.permissions, permission));
    redirect(cible ? cible[1] : "/acces-refuse");
  }

  // Le dollar est réservé à l'administrateur principal.
  const taux = acces.isPrincipal ? await tauxDuJour() : null;
  const montant = (n: number) => enDollars(n, taux);
  const admin = createAdminClient();
  const maintenant = Date.now();
  const il7j = new Date(maintenant - 7 * JOUR).toISOString();
  const il30j = new Date(maintenant - 30 * JOUR).toISOString();
  const dans7j = new Date(maintenant + 7 * JOUR).toISOString();
  const nowIso = new Date(maintenant).toISOString();

  const [
    { data: abonnements },
    { data: paiementsReussis },
    { data: paiementsBloques },
    { count: echecs7j },
    { data: comptes },
    { data: resume },
    { data: tailleBase },
    { data: fichiers },
    { count: brouillons },
    { data: visites },
  ] = await Promise.all([
    admin.from("subscriptions").select("tier, status, starts_at, ends_at, student_id, parent_id").eq("status", "active"),
    admin
      .from("payments")
      .select("amount_xof, paid_at")
      .eq("status", "success")
      .in("provider", ["saspay", "jeko"])
      .gte("paid_at", il30j),
    admin
      .from("payments")
      .select("id")
      .eq("status", "pending")
      .in("provider", ["saspay", "jeko"])
      .lt("created_at", new Date(maintenant - 15 * 60_000).toISOString()),
    admin
      .from("payments")
      .select("id", { count: "exact", head: true })
      .eq("status", "failed")
      .in("provider", ["saspay", "jeko"])
      .gte("created_at", il7j),
    admin.from("profiles").select("role, created_at").in("role", ["student", "parent"]),
    admin.rpc("admin_overview"),
    admin.rpc("admin_db_size"),
    admin.from("resources").select("file_size"),
    admin.from("resources").select("id", { count: "exact", head: true }).eq("published", false).is("cle_lecon", null),
    admin.rpc("site_visits_stats"),
  ]);

  const actifs = (abonnements ?? []).filter(
    (a) => a.tier !== "gratuit" && (!a.ends_at || a.ends_at > nowIso),
  );
  const payants = new Set(actifs.map((a) => a.student_id ?? a.parent_id)).size;
  const nouveaux7j = actifs.filter((a) => a.starts_at && a.starts_at >= il7j).length;
  const expirent7j = actifs.filter((a) => a.ends_at && a.ends_at <= dans7j).length;
  const ca30j = (paiementsReussis ?? []).reduce((s, p) => s + (p.amount_xof ?? 0), 0);

  const liste = comptes ?? [];
  const eleves = liste.filter((c) => c.role === "student").length;
  const parents = liste.filter((c) => c.role === "parent").length;
  const inscrits7j = liste.filter((c) => c.created_at >= il7j).length;
  const inscrits30j = liste.filter((c) => c.created_at >= il30j).length;
  const conversion = pourcent(payants, liste.length);

  const r = (resume ?? {}) as { questions_ia_aujourdhui?: number };
  const baseMo = mo(Number(tailleBase ?? 0));
  const stockageMo = mo((fichiers ?? []).reduce((s, f) => s + (f.file_size ?? 0), 0));
  const bloques = paiementsBloques?.length ?? 0;
  const alertes = [
    bloques > 0 && {
      texte: `${bloques} paiement${bloques > 1 ? "s" : ""} en attente depuis plus de 15 minutes`,
      lien: acces.isPrincipal ? "/admin/paiements?statut=pending" : null,
    },
    (echecs7j ?? 0) > 0 && {
      texte: `${echecs7j} paiement${(echecs7j ?? 0) > 1 ? "s" : ""} échoué${(echecs7j ?? 0) > 1 ? "s" : ""} cette semaine`,
      lien: acces.isPrincipal ? "/admin/paiements?statut=failed" : null,
    },
    expirent7j > 0 && {
      texte: `${expirent7j} abonnement${expirent7j > 1 ? "s" : ""} expire${expirent7j > 1 ? "nt" : ""} dans les 7 jours`,
      lien: null,
    },
    (brouillons ?? 0) > 0 && {
      texte: `${brouillons} contenu${(brouillons ?? 0) > 1 ? "s" : ""} non publié${(brouillons ?? 0) > 1 ? "s" : ""} dans la bibliothèque`,
      lien: "/admin/bibliotheque",
    },
    baseMo / BASE_MAX_MO >= 0.8 && { texte: "La base de données approche de la limite gratuite", lien: null },
    stockageMo / STOCKAGE_MAX_MO >= 0.8 && { texte: "Le stockage des fichiers approche de la limite gratuite", lien: null },
  ].filter(Boolean) as { texte: string; lien: string | null }[];

  const pObjectif = pourcent(payants, OBJECTIF_PAYANTS);

  type Stats = {
    aujourdhui: number;
    pages_aujourdhui: number;
    visiteurs_7j: number;
    visiteurs_30j: number;
    pages_30j: number;
    mobile_30j: number;
    par_jour: { jour: string; visiteurs: number; pages: number }[];
    pages_top: { path: string; visiteurs: number }[];
    sources_top: { source: string; visiteurs: number }[];
  };
  const vs = (visites ?? null) as Stats | null;
  const maxJour = Math.max(1, ...(vs?.par_jour ?? []).map((j) => j.visiteurs));
  const visiteursVersInscrits = vs && vs.visiteurs_30j > 0 ? Math.round((inscrits30j / vs.visiteurs_30j) * 1000) / 10 : 0;

  return (
    <main className="tdb">
      <header className="tdb-entete">
        <div>
          <p className="admin-eyebrow">PILOTAGE</p>
          <h2>Tableau de bord</h2>
          <p>Chiffres réels de la plateforme, mis à jour à chaque ouverture.</p>
        </div>
        {acces.isPrincipal && (
          <Link href="/admin/paiements" className="tdb-lien">
            Voir les paiements <ArrowRight size={16} aria-hidden="true" />
          </Link>
        )}
      </header>

      <section className="tdb-objectif" aria-label="Objectif élèves payants">
        <div className="tdb-objectif-texte">
          <Target size={22} aria-hidden="true" />
          <div>
            <p>Objectif : {OBJECTIF_PAYANTS} premiers élèves payants</p>
            <strong>{payants} / {OBJECTIF_PAYANTS}</strong>
          </div>
        </div>
        <div className="tdb-objectif-piste" role="progressbar" aria-valuemin={0} aria-valuemax={OBJECTIF_PAYANTS} aria-valuenow={payants}>
          <div className="tdb-objectif-barre" style={{ width: `${Math.max(pObjectif, 2)}%` }} />
        </div>
      </section>

      <h3 className="tdb-section">Ventes</h3>
      <div className="tdb-grille">
        <Indicateur icone={UsersRound} titre="Abonnés payants actifs" valeur={nombre(payants)} ton="vente" />
        <Indicateur icone={TrendingUp} titre="Nouveaux abonnements" valeur={nombre(nouveaux7j)} aide="7 derniers jours" ton="vente" />
        <Indicateur icone={CircleDollarSign} titre="Encaissé" valeur={montant(ca30j)} aide="30 derniers jours, paiements confirmés" ton="vente" />
        <Indicateur icone={CalendarClock} titre="Expirent bientôt" valeur={nombre(expirent7j)} aide="dans les 7 jours : à relancer" />
      </div>

      <h3 className="tdb-section">Croissance</h3>
      <div className="tdb-grille">
        <Indicateur icone={UserPlus} titre="Inscrits cette semaine" valeur={nombre(inscrits7j)} aide={`${nombre(inscrits30j)} sur 30 jours`} />
        <Indicateur icone={UsersRound} titre="Comptes" valeur={nombre(liste.length)} aide={`${nombre(eleves)} élève${eleves > 1 ? "s" : ""} · ${nombre(parents)} parent${parents > 1 ? "s" : ""}`} />
        <Indicateur icone={Target} titre="Passage à l’abonnement" valeur={`${conversion} %`} aide="abonnés payants sur comptes inscrits" />
        <Indicateur icone={BrainCircuit} titre="Questions au tuteur" valeur={nombre(Number(r.questions_ia_aujourdhui ?? 0))} aide="aujourd’hui" />
      </div>

      <h3 className="tdb-section">Visiteurs du site</h3>
      {!vs ? (
        <p className="tdb-vide">Le compteur de visiteurs n’est pas encore activé.</p>
      ) : (
        <>
          <div className="tdb-grille">
            <Indicateur icone={Eye} titre="Visiteurs aujourd’hui" valeur={nombre(vs.aujourdhui)} aide={`${nombre(vs.pages_aujourdhui)} page${vs.pages_aujourdhui > 1 ? "s" : ""} ouverte${vs.pages_aujourdhui > 1 ? "s" : ""}`} />
            <Indicateur icone={Eye} titre="Visiteurs sur 7 jours" valeur={nombre(vs.visiteurs_7j)} />
            <Indicateur icone={Eye} titre="Visiteurs sur 30 jours" valeur={nombre(vs.visiteurs_30j)} aide={`${pourcent(vs.mobile_30j, vs.visiteurs_30j)} % sur téléphone`} />
            <Indicateur icone={UserPlus} titre="Visiteurs qui s’inscrivent" valeur={`${visiteursVersInscrits.toLocaleString("fr-FR")} %`} aide="inscrits sur visiteurs, 30 jours" />
          </div>
          <section className="tdb-panneau" aria-labelledby="tdb-visites-jour">
            <h3 id="tdb-visites-jour">Visiteurs par jour (14 jours)</h3>
            <ol className="tdb-barres">
              {vs.par_jour.map((j) => (
                <li key={j.jour} title={`${new Date(j.jour).toLocaleDateString("fr-FR")} : ${j.visiteurs} visiteur${j.visiteurs > 1 ? "s" : ""}`}>
                  <span className="tdb-barres-valeur">{j.visiteurs}</span>
                  <span className="tdb-barres-barre" style={{ height: `${Math.max(2, (j.visiteurs / maxJour) * 100)}%` }} />
                  <span className="tdb-barres-jour">{new Date(j.jour).toLocaleDateString("fr-FR", { day: "numeric", month: "numeric", timeZone: "UTC" })}</span>
                </li>
              ))}
            </ol>
          </section>
          <div className="tdb-deux">
            <section className="tdb-panneau" aria-labelledby="tdb-visites-pages">
              <h3 id="tdb-visites-pages">Pages d’arrivée (30 jours)</h3>
              {vs.pages_top.length === 0 ? (
                <p className="tdb-vide">Pas encore de visite enregistrée.</p>
              ) : (
                <ul className="tdb-classement">
                  {vs.pages_top.map((p) => (
                    <li key={p.path}><span>{p.path === "/" ? "Accueil" : p.path}</span><strong>{nombre(p.visiteurs)}</strong></li>
                  ))}
                </ul>
              )}
            </section>
            <section className="tdb-panneau" aria-labelledby="tdb-visites-sources">
              <h3 id="tdb-visites-sources">D’où viennent-ils ? (30 jours)</h3>
              {vs.sources_top.length === 0 ? (
                <p className="tdb-vide">Pas encore de visite enregistrée.</p>
              ) : (
                <ul className="tdb-classement">
                  {vs.sources_top.map((s) => (
                    <li key={s.source}><span>{s.source === "direct" ? "Accès direct" : s.source}</span><strong>{nombre(s.visiteurs)}</strong></li>
                  ))}
                </ul>
              )}
            </section>
          </div>
          <p className="tdb-note">Comptage anonyme : ni nom, ni adresse IP, ni cookie. Robots et administration exclus.</p>
        </>
      )}

      <div className="tdb-deux">
        <section className="tdb-panneau" aria-labelledby="tdb-alertes">
          <h3 id="tdb-alertes"><AlertTriangle size={18} aria-hidden="true" /> À traiter</h3>
          {alertes.length === 0 ? (
            <p className="tdb-vide">Rien à signaler pour le moment.</p>
          ) : (
            <ul className="tdb-alertes">
              {alertes.map((a) => (
                <li key={a.texte}>
                  {a.lien ? <Link href={a.lien}>{a.texte} <ArrowRight size={14} aria-hidden="true" /></Link> : a.texte}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="tdb-panneau" aria-labelledby="tdb-limites">
          <h3 id="tdb-limites"><Database size={18} aria-hidden="true" /> Limites gratuites</h3>
          <Jauge titre="Base de données" valeur={baseMo} max={BASE_MAX_MO} unite="Mo" />
          <Jauge titre="Fichiers de la bibliothèque" valeur={stockageMo} max={STOCKAGE_MAX_MO} unite="Mo" />
          <p className="tdb-note">
            <BookOpen size={14} aria-hidden="true" /> Les fiches en texte ne comptent presque rien : préférez-les aux PDF.
          </p>
        </section>
      </div>
    </main>
  );
}
