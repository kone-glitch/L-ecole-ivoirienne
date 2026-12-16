import Link from "next/link";
import { BookOpenCheck, Eye, Map as Plan, RefreshCw, Settings2, ShieldAlert } from "lucide-react";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { clairEstPrive, lireClairPrive } from "@/lib/clair-prive";
import { lireCatalogueClair } from "@/lib/clair-catalogue";
import { CLAIR, examinerClair, RUBRIQUES } from "@/lib/clair-regles";
import "../intelligence/intelligence.css";

export const dynamic = "force-dynamic";

const ORIGINES: Record<string, string> = { valide: "Leçon validée", site: "Lecture directe du site", aucune: "Rien trouvé" };
const OFFRES: Record<string, string> = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };
const REGLAGES = [
  ["/admin/classes", "Classes, séries et matières"],
  ["/admin/concours", "Ouvrir ou verrouiller une préparation"],
  ["/admin/connaissances/clair", "Lire et valider les cours de Clair"],
  ["/admin/connaissances", "Ajouter ou modifier une connaissance"],
  ["/admin/intelligence/programmes", "Programmes officiels"],
  ["/admin/intelligence/zones", "Zones et tuteurs"],
  ["/admin/offres", "Droits de chaque offre"],
  ["/admin/special", "LEI Spécial"],
];

async function lirePage(): Promise<string | null> {
  try {
    const r = await fetch(`${CLAIR}/`, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) });
    const texte = r.ok ? await r.text() : "";
    return texte.length > 0 && texte.length <= 1_500_000 ? texte : null;
  } catch {
    return null;
  }
}

type Consultation = { agent_id: string; zone: string; offre: string; origine: string; nombre: number };

export default async function Page() {
  await requirePrincipalAdmin();
  const admin = createAdminClient();
  const depuis = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const [catalogue, html, lecons, consultations, rangees, classes, matieres, programme] = await Promise.all([
    lireCatalogueClair().catch(() => null),
    lirePage(),
    admin.rpc("clair_etat"),
    admin.from("clair_consultations").select("agent_id, zone, offre, origine, nombre").gte("jour", depuis).limit(5000),
    admin.from("ai_knowledge").select("level_id, concours_id, subject_id, kind, access_tier").eq("active", true).neq("kind", "consignes").limit(5000),
    admin.from("levels").select("id, name").eq("is_open", true).order("position").order("id"),
    admin.from("subjects").select("id, name").order("name"),
    admin.from("level_subjects").select("level_id, subject_id"),
  ]);
  const estPrive = clairEstPrive();
  const prive = estPrive ? await lireClairPrive() : null;
  const codesClasses = new Map((catalogue?.classes ?? []).map((c) => [c.nom, c.code]));
  const codesMatieres = new Map((catalogue?.matieres ?? []).map((m) => [m.nom, m.code]));
  const surClair = (classe: string, matiere: string, type: string) => (prive?.cours ?? []).filter((c) =>
    c.type === type && c.matiere === codesMatieres.get(matiere) && c.classes?.includes(codesClasses.get(classe) ?? "")).length;
  const releve = !estPrive && catalogue && html ? examinerClair(html, catalogue) : null;
  const statuts = ((lecons.data ?? []) as { statut: string }[]).map((l) => l.statut);
  const validees = statuts.filter((s) => s === "identique").length;
  const attente = statuts.filter((s) => ["nouvelle", "modifiee"].includes(s)).length;
  const totaux = new Map<string, Consultation>();
  for (const c of (consultations.data ?? []) as Consultation[]) {
    const cle = [c.agent_id, c.zone, c.offre, c.origine].join("|");
    totaux.set(cle, { ...c, nombre: (totaux.get(cle)?.nombre ?? 0) + c.nombre });
  }
  const lignes = [...totaux.values()].sort((a, b) => b.nombre - a.nombre);
  type Rangee = { level_id: number | null; concours_id: number | null; subject_id: number | null; kind: string; access_tier: string };
  const fiches = (rangees.data ?? []) as Rangee[];
  const planIncomplet = Boolean(rangees.error || classes.error || matieres.error || programme.error);
  const plan = (classes.data ?? []).map((c) => ({
    ...c,
    matieres: (matieres.data ?? [])
      .filter((m) => (programme.data ?? []).some((p) => p.level_id === c.id && p.subject_id === m.id))
      .map((m) => ({ ...m, fiches: fiches.filter((f) => f.level_id === c.id && f.subject_id === m.id) })),
  }));
  const heure = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Abidjan" }).format(new Date());

  return (
    <div className="tdb">
      <div className="tdb-entete">
        <div>
          <p className="admin-eyebrow">CONTENUS</p>
          <h2>Synchronisation avec Clair</h2>
          <p>Clair lit ici les classes, matières, préparations et offres. Les prix, paiements et comptes ne sont jamais envoyés.</p>
        </div>
      </div>

      <section className="tdb-panneau">
        <h3><RefreshCw size={18} aria-hidden="true" /> État</h3>
        <p className="lei-etats">
          <span className={`lei-etat ${catalogue ? "is-actif" : ""}`}>{catalogue ? "Catalogue prêt" : "Catalogue indisponible"}</span>
          <span className={`lei-etat ${(estPrive ? prive : html) ? "is-actif" : ""}`}>{estPrive ? (prive ? `Clair privé relié : ${prive.cours.length} leçons` : "Clair privé ne répond pas ou refuse la clé") : html ? "Clair répond" : "Clair ne répond pas"}</span>
          {releve && <span className={`lei-etat ${releve.synchro ? "is-actif" : ""}`}>{releve.synchro ? "Clair synchronisé" : "Version synchronisée pas encore publiée sur Clair"}</span>}
        </p>
        {catalogue && (
          <p className="tdb-carte-aide">
            Envoyé à Clair : {catalogue.classes.length} classes dont {catalogue.classes.filter((c) => c.statut === "ouverte").length} ouvertes,{" "}
            {catalogue.matieres.length} matières, {catalogue.preparations.length} préparations dont{" "}
            {catalogue.preparations.filter((p) => p.statut === "disponible").length} disponible(s), {catalogue.offres.length} offres.
          </p>
        )}
        <p className="tdb-carte-aide">Contrôlé le {heure}. Un changement fait dans l’administration arrive sur Clair en une à deux minutes environ, au prochain affichage de la page.</p>
        <a href="/admin/clair" className="self-start rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">Contrôler maintenant</a>
      </section>

      {releve && (releve.payantsPublics > 0 || releve.matieresInconnues.length > 0 || releve.classesSansFiche.length > 0) && (
        <section className="tdb-panneau">
          <h3><ShieldAlert size={18} aria-hidden="true" /> À corriger</h3>
          <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
            {releve.payantsPublics > 0 && (
              <li>{releve.payantsPublics} contenus Standard ou Premium sont lisibles par tous sur Clair. Valide d’abord leur copie réservée, puis retire-les du site.</li>
            )}
            {releve.matieresInconnues.length > 0 && <li>Matières présentes sur Clair, absentes de L’École : {releve.matieresInconnues.join(", ")}.</li>}
            {releve.classesSansFiche.length > 0 && <li>Classes ouvertes sans fiche sur Clair : {releve.classesSansFiche.join(", ")}.</li>}
          </ul>
        </section>
      )}

      <section className="tdb-panneau">
        <h3><BookOpenCheck size={18} aria-hidden="true" /> Leçons pour les tuteurs</h3>
        {lecons.error ? <p className="tdb-vide">Les leçons n’ont pas pu être lues.</p> : (
          <p className="lei-etats">
            <span className="lei-etat is-actif">{validees} validée(s)</span>
            <span className="lei-etat">{attente} à valider</span>
          </p>
        )}
        <p className="tdb-carte-aide">Un tuteur reçoit seulement les leçons de la classe de l’élève et de son offre.</p>
      </section>

      <section className="tdb-panneau">
        <h3><Plan size={18} aria-hidden="true" /> Plan : où le tuteur va chercher</h3>
        <p className="tdb-carte-aide">Le tuteur ouvre la classe de l’élève, puis la matière, puis la rubrique demandée, et seulement les offres payées. En LEI Spécial, il ouvre le niveau payé pour cette matière. G = Gratuit, S = Standard, P = Premium : leçons validées ici.{prive ? " Clair : leçons lues directement sur Clair." : ""}</p>
        {planIncomplet ? <p className="tdb-vide">Le plan n’a pas pu être lu.</p> : plan.map((c) => (
          <details key={c.id} className="mt-2 rounded-lg border bg-white p-3">
            <summary className="cursor-pointer font-semibold">{c.name} · {c.matieres.filter((m) => m.fiches.length > 0 || RUBRIQUES.some((r) => surClair(c.name, m.name, r.code) > 0)).length} matière(s) remplie(s) sur {c.matieres.length}</summary>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr><th className="p-2">Matière</th>{RUBRIQUES.map((r) => <th key={r.code} className="p-2">{r.nom}</th>)}</tr></thead>
                <tbody>
                  {c.matieres.map((m) => (
                    <tr key={m.id} className="border-t">
                      <td className="p-2 font-semibold">{m.name}</td>
                      {RUBRIQUES.map((r) => {
                        const ici = m.fiches.filter((f) => f.kind === r.code);
                        const detail = Object.keys(OFFRES).flatMap((o) => {
                          const n = ici.filter((f) => f.access_tier === o).length;
                          return n ? [`${OFFRES[o][0]} ${n}`] : [];
                        });
                        const direct = surClair(c.name, m.name, r.code);
                        if (direct) detail.push(`Clair ${direct}`);
                        return <td key={r.code} className="p-2">{detail.join(" · ") || <span className="text-slate-500">vide</span>}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ))}
        <p className="tdb-carte-aide">Leçons sans matière : {fiches.filter((f) => f.subject_id === null).length}. Leçons de concours : {fiches.filter((f) => f.concours_id !== null).length}.</p>
      </section>

      <section className="tdb-panneau">
        <h3><Eye size={18} aria-hidden="true" /> Consultations des 30 derniers jours</h3>
        {consultations.error ? <p className="tdb-vide">Le journal n’est pas encore installé ou ne répond pas.</p> : lignes.length === 0 ? (
          <p className="tdb-vide">Aucune consultation pour le moment.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr><th className="p-2">Agent</th><th className="p-2">Zone</th><th className="p-2">Offre</th><th className="p-2">Résultat</th><th className="p-2">Nombre</th></tr></thead>
              <tbody>
                {lignes.slice(0, 60).map((c) => (
                  <tr key={[c.agent_id, c.zone, c.offre, c.origine].join("|")} className="border-t">
                    <td className="p-2 uppercase">{c.agent_id}</td><td className="p-2">{c.zone}</td><td className="p-2">{OFFRES[c.offre]}</td>
                    <td className="p-2">{ORIGINES[c.origine]}</td><td className="p-2">{c.nombre}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="tdb-carte-aide">Aucun nom d’élève et aucune question ne sont enregistrés ici.</p>
      </section>

      <section className="tdb-panneau">
        <h3><Settings2 size={18} aria-hidden="true" /> Réglages</h3>
        <ul className="grid gap-2 sm:grid-cols-2">
          {REGLAGES.map(([href, nom]) => (
            <li key={href}><Link href={href} className="block rounded-lg border px-4 py-3 text-sm font-semibold">{nom}</Link></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
