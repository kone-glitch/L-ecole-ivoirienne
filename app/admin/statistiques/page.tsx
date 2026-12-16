import { enDollars } from "@/lib/dollars";
import { tauxDuJour } from "@/lib/taux-dollar";
import Link from "next/link";
import { requireAdminPermission } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { messagesEstimesPourEchanges } from "@/lib/abonnements-affichage";

type Resume = {
  parents: number;
  eleves: number;
  eleves_seuls: number;
  inscrits_7j: number;
  abonnes_actifs: number;
  standard_actifs: number;
  premium_actifs: number;
  paiements_attente: number;
  revenus_total: number;
  revenus_30j: number;
  conversations: number;
  messages: number;
  questions_ia_aujourdhui: number;
  visiteurs_aujourdhui: number;
  visiteurs_total: number;
  pages_vues_total: number;
  fiches_ia: number;
  cours: number;
};

type Jour = {
  jour: string;
  visiteurs: number;
  pages_vues: number;
  inscriptions: number;
  questions_ia: number;
  eleves_actifs: number;
  revenus: number;
};

const nombre = (n: number) => new Intl.NumberFormat("fr-FR").format(Number(n) || 0);
const jourFr = (d: string) =>
  new Date(d + "T00:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const NOMS_PAGES: Record<string, string> = {
  "/": "Accueil",
  "/connexion": "Connexion",
  "/inscription": "Inscription parent",
  "/inscription-eleve": "Inscription élève",
};

function Carte({ titre, valeur, aide }: { titre: string; valeur: string; aide?: string }) {
  return (
    <div className="rounded-lg border bg-white p-4">
      <p className="text-sm text-slate-600">{titre}</p>
      <p className="text-2xl font-bold">{valeur}</p>
      {aide && <p className="mt-1 text-xs text-slate-500">{aide}</p>}
    </div>
  );
}

function Cellule({
  valeur,
  max,
  format,
}: {
  valeur: number;
  max: number;
  format?: (n: number) => string;
}) {
  const v = Number(valeur) || 0;
  return (
    <td className="p-2">
      <div className="flex items-center gap-2">
        <span className="w-24 shrink-0">{format ? format(v) : nombre(v)}</span>
        <div className="h-2 flex-1 rounded bg-slate-100">
          <div className="h-2 rounded bg-emerald-500" style={{ width: `${Math.round((v / max) * 100)}%` }} />
        </div>
      </div>
    </td>
  );
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ jours?: string }>;
}) {
  const { jours } = await searchParams;
  const nb = [7, 30, 90].includes(Number(jours)) ? Number(jours) : 30;

  const acces = await requireAdminPermission("stats:read");
  const tauxDollar = acces.isPrincipal ? await tauxDuJour() : null;
  const montant = (n: number) => enDollars(n, tauxDollar);

  const admin = createAdminClient();
  const { data: resume } = await admin.rpc("admin_overview");
  const r = (resume ?? {}) as Partial<Resume>;
  const { data: serie } = await admin.rpc("admin_series", { p_days: nb });
  const liste = (serie ?? []) as Jour[];

  const maintenant = new Date().toISOString();
  const { data: special } = await admin.from("special_abonnements").select("client_id")
    .is("annule_le", null).lte("debut", maintenant).gt("fin", maintenant).limit(5000);

  const depuis = new Date(Date.now() - nb * 86400000).toISOString().slice(0, 10);
  const { data: lignesPages } = await admin
    .from("visit_counts")
    .select("path, views, visitors")
    .gte("day", depuis);
  const parPage = new Map<string, { vues: number; visiteurs: number }>();
  for (const l of lignesPages ?? []) {
    const a = parPage.get(l.path) ?? { vues: 0, visiteurs: 0 };
    a.vues += l.views;
    a.visiteurs += l.visitors;
    parPage.set(l.path, a);
  }
  const pages = Array.from(parPage.entries()).sort((a, b) => b[1].vues - a[1].vues);

  const somme = (cle: keyof Jour) => liste.reduce((s, j) => s + Number(j[cle] || 0), 0);
  const maxi = (cle: keyof Jour) => Math.max(1, ...liste.map((j) => Number(j[cle] || 0)));
  const maxiMessagesIa = messagesEstimesPourEchanges(maxi("questions_ia"));
  const totVisiteurs = somme("visiteurs");
  const totInscriptions = somme("inscriptions");
  const taux = totVisiteurs > 0 ? Math.round((totInscriptions / totVisiteurs) * 1000) / 10 : null;

  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <header className="mb-6"><h1 className="font-display text-3xl font-bold leading-tight">Statistiques</h1></header>

      <h2 className="mb-3 text-lg font-semibold">Aujourd'hui</h2>
      <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Carte titre="Visiteurs" valeur={nombre(r.visiteurs_aujourdhui ?? 0)} />
        <Carte
          titre="Messages IA estimés (aujourd'hui)"
          valeur={nombre(messagesEstimesPourEchanges(r.questions_ia_aujourdhui ?? 0))}
          aide="1 échange complet = 2 messages"
        />
        <Carte titre="Paiements en attente" valeur={nombre(r.paiements_attente ?? 0)} />
        <Carte titre="Inscrits (7 jours)" valeur={nombre(r.inscrits_7j ?? 0)} />
      </div>

      <h2 className="mb-3 text-lg font-semibold">Comptes et abonnements</h2>
      <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Carte titre="Parents" valeur={nombre(r.parents ?? 0)} />
        <Carte titre="Élèves" valeur={nombre(r.eleves ?? 0)} aide={`${nombre(r.eleves_seuls ?? 0)} non liés à un parent`} />
        <Carte titre="Abonnés actifs" valeur={nombre(r.abonnes_actifs ?? 0)} aide={`${nombre(r.standard_actifs ?? 0)} Standard · ${nombre(r.premium_actifs ?? 0)} Premium`} />
        <Carte titre="LEI Spécial" valeur={nombre(new Set(special?.map((a) => a.client_id)).size)} aide={`${nombre(special?.length ?? 0)} matière(s) active(s), comptées à part`} />
        <Carte titre="Revenus 30 jours" valeur={montant(r.revenus_30j ?? 0)} aide={`Total : ${montant(r.revenus_total ?? 0)}`} />
      </div>

      <h2 className="mb-3 text-lg font-semibold">Contenu et activité</h2>
      <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Carte titre="Fiches de l'IA" valeur={nombre(r.fiches_ia ?? 0)} />
        <Carte titre="Cours" valeur={nombre(r.cours ?? 0)} />
        <Carte titre="Conversations" valeur={nombre(r.conversations ?? 0)} />
        <Carte titre="Messages enregistrés" valeur={nombre(r.messages ?? 0)} />
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Évolution par jour</h2>
        <div className="flex gap-2 text-sm">
          {[7, 30, 90].map((n) => (
            <Link
              key={n}
              href={`/admin/statistiques?jours=${n}`}
              className={`rounded px-3 py-1 ${n === nb ? "bg-emerald-600 font-semibold text-white" : "border bg-white hover:bg-slate-50"}`}
            >
              {n} jours
            </Link>
          ))}
        </div>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Carte titre={`Visiteurs (${nb} j)`} valeur={nombre(totVisiteurs)} />
        <Carte titre={`Inscriptions (${nb} j)`} valeur={nombre(totInscriptions)} />
        <Carte titre="Taux d'inscription" valeur={taux === null ? "–" : `${taux} %`} aide="inscriptions / visiteurs" />
        <Carte titre={`Revenus (${nb} j)`} valeur={montant(somme("revenus"))} />
      </div>

      <div className="mb-8 space-y-3 md:hidden">
        {liste.map((j) => (
          <article key={j.jour} className="rounded-2xl border bg-white p-3 shadow-sm">
            <h3 className="mb-3 text-sm font-bold">{jourFr(j.jour)}</h3>
            <dl className="grid grid-cols-2 gap-2">
              {[
                ["Visiteurs", nombre(j.visiteurs)],
                ["Inscriptions", nombre(j.inscriptions)],
                ["Élèves actifs", nombre(j.eleves_actifs)],
                ["Messages IA", nombre(messagesEstimesPourEchanges(j.questions_ia))],
                ["Revenus", montant(j.revenus)],
              ].map(([label, valeur]) => (
                <div key={label} className="min-w-0 rounded-xl bg-slate-50 p-2.5">
                  <dt className="text-xs leading-snug text-slate-600">{label}</dt>
                  <dd className="mt-1 break-words text-sm font-semibold text-slate-900">{valeur}</dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
      </div>

      <div className="mb-8 hidden overflow-x-auto rounded-lg border bg-white md:block">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b bg-slate-50 text-left text-slate-600">
              <th className="p-2">Jour</th>
              <th className="p-2">Visiteurs</th>
              <th className="p-2">Inscriptions</th>
              <th className="p-2">Élèves actifs</th>
              <th className="p-2">Messages IA (estimés)</th>
              <th className="p-2">Revenus</th>
            </tr>
          </thead>
          <tbody>
            {liste.map((j) => (
              <tr key={j.jour} className="border-b last:border-0">
                <td className="p-2 font-medium">{jourFr(j.jour)}</td>
                <Cellule valeur={j.visiteurs} max={maxi("visiteurs")} />
                <Cellule valeur={j.inscriptions} max={maxi("inscriptions")} />
                <Cellule valeur={j.eleves_actifs} max={maxi("eleves_actifs")} />
                <Cellule
                  valeur={messagesEstimesPourEchanges(j.questions_ia)}
                  max={maxiMessagesIa}
                />
                <Cellule valeur={j.revenus} max={maxi("revenus")} format={montant} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="mb-3 text-lg font-semibold">Pages les plus vues ({nb} jours)</h2>
      <ul className="mb-8 flex flex-col gap-2">
        {pages.map(([chemin, v]) => (
          <li key={chemin} className="flex items-center justify-between rounded-lg border bg-white p-3 text-sm">
            <span className="font-medium">{NOMS_PAGES[chemin] ?? chemin}</span>
            <span className="text-slate-600">{nombre(v.vues)} vues · {nombre(v.visiteurs)} visiteurs</span>
          </li>
        ))}
        {pages.length === 0 && <p className="text-slate-600">Aucune visite enregistrée pour l'instant.</p>}
      </ul>

      <p className="text-xs text-slate-500">
        Les visiteurs sont comptés une fois par jour et par navigateur, sans enregistrer d'adresse IP ni d'identité.
        Les revenus incluent les activations manuelles au prix de l'offre, pas le montant réellement reçu, et excluent
        les paiements de test.
      </p>
    </main>
  );
}
