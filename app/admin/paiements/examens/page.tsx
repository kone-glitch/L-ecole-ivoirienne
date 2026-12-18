import Link from "next/link";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const BASE = "/admin/paiements/examens";
const TAILLE = 30;
const MAX_PAGE = 1000;
const STATUTS = {
  en_cours: { texte: "En attente", classe: "is-attente" },
  confirme: { texte: "Confirmé", classe: "is-ok" },
  echec: { texte: "Échec", classe: "is-echec" },
} as const;

type Statut = keyof typeof STATUTS;
type Commande = {
  id: string;
  quiz_id: string;
  classe_id: number;
  eleve_id: string | null;
  payeur_id: string | null;
  montant_xof: number;
  etat: Statut;
  cree_le: string;
  confirme_le: string | null;
};

const quand = (valeur: string) =>
  new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Abidjan" }).format(new Date(valeur));
const nomInconnu = "Compte indisponible";

export default async function ListePaiementsExamens({
  searchParams,
}: { searchParams: Promise<{ mode?: string; statut?: string; page?: string }> }) {
  // Même niveau d’accès que la section Paiements, y compris avec son URL directe.
  await requirePrincipalAdmin();
  const params = await searchParams;
  const mode = params.mode === "test" ? "test" : "reel";
  const statut = typeof params.statut === "string" && Object.hasOwn(STATUTS, params.statut)
    ? params.statut as Statut : "";
  const page = typeof params.page === "string" && /^[1-9]\d{0,3}$/.test(params.page)
    ? Math.min(Number(params.page), MAX_PAGE) : 1;
  const debut = (page - 1) * TAILLE;

  const admin = createAdminClient();
  let requete = admin.from("examen_paiements")
    .select("id, quiz_id, classe_id, eleve_id, payeur_id, montant_xof, etat, cree_le, confirme_le")
    .eq("fournisseur", mode === "test" ? "saspay_sandbox" : "saspay");
  if (statut) requete = requete.eq("etat", statut);
  const { data, error } = await requete.order("cree_le", { ascending: false })
    .order("id", { ascending: false }).range(debut, debut + TAILLE);
  const lignes = ((data ?? []) as Commande[]).slice(0, TAILLE);
  const suite = (data?.length ?? 0) > TAILLE && page < MAX_PAGE;

  const idsProfils = [...new Set(lignes.flatMap((p) => [p.eleve_id, p.payeur_id]).filter((id): id is string => Boolean(id)))];
  const idsExamens = [...new Set(lignes.map((p) => p.quiz_id))];
  const idsClasses = [...new Set(lignes.map((p) => p.classe_id))];
  const [profils, examens, classes] = await Promise.all([
    idsProfils.length ? admin.from("profiles").select("id, full_name").in("id", idsProfils) : { data: [], error: null },
    idsExamens.length ? admin.from("quiz").select("id, title").in("id", idsExamens) : { data: [], error: null },
    idsClasses.length ? admin.from("levels").select("id, name").in("id", idsClasses) : { data: [], error: null },
  ]);
  const noms = new Map(profils.data?.map((p) => [p.id, p.full_name]));
  const titres = new Map(examens.data?.map((q) => [q.id, q.title]));
  const niveaux = new Map(classes.data?.map((c) => [c.id, c.name]));
  const nom = (id: string | null) => id ? noms.get(id) || nomInconnu : nomInconnu;
  const url = (options: { mode?: string; statut?: string; page?: number }) => {
    const query = new URLSearchParams({ mode: options.mode ?? mode });
    const etat = options.statut ?? statut;
    if (etat) query.set("statut", etat);
    if (options.page) query.set("page", String(options.page));
    return `${BASE}?${query.toString()}`;
  };

  return <main className="tdb">
    <header className="tdb-entete">
      <div>
        <Link href="/admin/paiements" className="pay-reverifier">← Paiements des abonnements</Link>
        <h2>Paiements des grands examens</h2>
        <p>Montants enregistrés pour chaque commande, distincts des abonnements. Les heures sont celles d’Abidjan.</p>
      </div>
    </header>
    <nav className="pay-filtres" aria-label="Filtres des paiements des grands examens">
      <div>
        {([["reel", "Réels"], ["test", "Tests SasPay"]] as const).map(([v, t]) =>
          <Link key={v} href={url({ mode: v })} className={mode === v ? "is-active" : ""} aria-current={mode === v ? "page" : undefined}>{t}</Link>)}
      </div>
      <div>
        {([["", "Tous"], ["confirme", "Confirmés"], ["en_cours", "En attente"], ["echec", "Échecs"]] as const).map(([v, t]) =>
          <Link key={v} href={url({ statut: v })} className={statut === v ? "is-active" : ""} aria-current={statut === v ? "page" : undefined}>{t}</Link>)}
      </div>
    </nav>
    {mode === "test" ? <p role="status">Données de test. Ces paiements ne donnent pas accès en production.</p> : null}
    {error ? <p role="alert" className="site-settings-error">Impossible de charger les paiements pour le moment.</p>
      : !lignes.length ? <p className="tdb-vide">Aucun paiement pour ces filtres sur cette page.</p>
      : <div className="pay-table-wrap">
        {profils.error || examens.error || classes.error ? <p role="alert">Certains libellés n’ont pas pu être chargés.</p> : null}
        <table className="pay-table">
          <thead><tr><th scope="col">Grand examen</th><th scope="col">Élève</th><th scope="col">Payeur</th><th scope="col">Créé le</th><th scope="col">Confirmé le</th><th scope="col" className="num">Montant</th><th scope="col">Statut</th></tr></thead>
          <tbody>{lignes.map((p) => {
            const etat = STATUTS[p.etat];
            return <tr key={p.id}>
              <td>{titres.get(p.quiz_id) || "Examen indisponible"}<span className="pay-sous">{niveaux.get(p.classe_id) || "Classe indisponible"}</span></td>
              <td>{nom(p.eleve_id)}</td>
              <td>{p.payeur_id && p.payeur_id === p.eleve_id ? "L’élève" : nom(p.payeur_id)}</td>
              <td>{quand(p.cree_le)}</td>
              <td>{p.confirme_le ? quand(p.confirme_le) : "—"}</td>
              <td className="num">{p.montant_xof} FCFA</td>
              <td><span className={`pay-badge ${etat?.classe ?? ""}`}>{etat?.texte ?? "Statut inconnu"}</span></td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
    <nav className="pay-filtres" aria-label="Pages des paiements">
      <div>
        {page > 1 && <Link href={url({ page: page - 1 })}>Page précédente</Link>}
        <span>Page {page}</span>
        {suite && <Link href={url({ page: page + 1 })}>Page suivante</Link>}
      </div>
    </nav>
  </main>;
}
