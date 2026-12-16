import { enDollars } from "@/lib/dollars";
import { tauxDuJour } from "@/lib/taux-dollar";
import NoteTaux from "@/app/admin/NoteTaux";
import ChampMontant from "@/app/admin/ChampMontant";
import Link from "next/link";
import BoutonConfirme from "@/app/BoutonConfirme";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ajouterMatiereConcours, ajouterReduction, ajouterTarif, annulerCommande, changerPrix, enregistrerFormule, reglerAgent, reglerSystemes, reglerVente, supprimerLigne,
} from "./actions";

import { NIVEAUX, NOMS_NIVEAUX, type Niveau } from "@/lib/special-regles";
import Suivi from "./Suivi";

export const dynamic = "force-dynamic";

type Formule = { id: number; nom: string; duree_jours: number; seances: number; minutes: number; questions_jour: number; avantages: string | null; active: boolean; niveau: Niveau };
type Ligne = { id: number; nom: string };
type Concours = Ligne & { source_url: string | null; verifie_le: string | null; specialites: Ligne[] };
type Commande = { payment_id: string; client_id: string; total_xof: number; parcours: string; annulee_le: string | null; motif: string | null; cree_le: string; devis: { lignes: { nom: string }[] }; paiement: { status: string; amount_xof: number; credit_xof: number; provider: string } };

const SYSTEMES = [
  ["bibliotheque", "Bibliothèque et fiches du tuteur", "Cours, fiches, exercices et annales de la matière payée, au niveau payé, dans la classe de l’élève."],
  ["quiz_examens", "Quiz et examens blancs", "Quiz, examens, notes et classements de la matière. Même limite par jour que Standard."],
  ["cours_du_jour", "Emploi du temps et cours du jour", "L’élève programme ses matières payées. Chaque cours compte pour une question."],
  ["telechargements", "Téléchargements", "Documents de la matière payée et conversations de l’élève avec son tuteur."],
] as const;
const CHAMP = "mt-1 w-full rounded border p-2";
const BOUTON = "self-end rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700";
const GRILLE = "mt-3 grid items-end gap-3 sm:grid-cols-3";

function Supprimer({ type, id, nom }: { type: "tarif" | "reduction" | "matiere"; id: number; nom: string }) {
  return (
    <form action={supprimerLigne}>
      <input type="hidden" name="type" value={type} /><input type="hidden" name="id" value={id} />
      <BoutonConfirme message={`Supprimer « ${nom} » ? Les abonnements déjà payés ne changent pas.`} className="text-sm text-red-700 underline">Supprimer</BoutonConfirme>
    </form>
  );
}

function FormFormule({ f }: { f?: Formule }) {
  return (
    <form action={enregistrerFormule} className={GRILLE}>
      {f && <input type="hidden" name="id" value={f.id} />}
      <label className="text-sm">Nom<input name="nom" required minLength={2} maxLength={60} defaultValue={f?.nom} className={CHAMP} /></label>
      <label className="text-sm">Niveau<select name="niveau" required defaultValue={f?.niveau ?? "standard"} className={CHAMP}>{NIVEAUX.map((n) => <option key={n} value={n}>{NOMS_NIVEAUX[n]}</option>)}</select></label>
      <label className="text-sm">Durée (jours)<input name="duree_jours" type="number" required min={1} max={400} defaultValue={f?.duree_jours} className={CHAMP} /></label>
      <label className="text-sm">Nombre de séances<input name="seances" type="number" required min={1} max={400} defaultValue={f?.seances} className={CHAMP} /></label>
      <label className="text-sm">Minutes par séance<input name="minutes" type="number" required min={10} max={240} defaultValue={f?.minutes} className={CHAMP} /></label>
      <label className="text-sm">Questions à l’IA par jour<input name="questions_jour" type="number" required min={1} max={200} defaultValue={f?.questions_jour} className={CHAMP} /></label>
      <label className="text-sm">Autres avantages (facultatif)<input name="avantages" maxLength={400} defaultValue={f?.avantages ?? ""} className={CHAMP} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={f?.active ?? true} /> Proposée aux utilisateurs</label>
      <button className={BOUTON}>{f ? "Enregistrer" : "Ajouter la formule"}</button>
    </form>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; erreur?: string }> }) {
  await requirePrincipalAdmin();
  const taux = await tauxDuJour();
  const montant = (n: number) => enDollars(n, taux);
  const { ok, erreur } = await searchParams;
  const admin = createAdminClient();
  const maintenant = new Date().toISOString();
  const lectures = await Promise.all([
    admin.from("special_config").select("vente_ouverte, abonnement_general_requis, bibliotheque, quiz_examens, cours_du_jour, telechargements").eq("singleton", true).maybeSingle(),
    admin.from("special_formules").select("*").order("niveau", { ascending: false }).order("duree_jours"),
    admin.from("special_tarifs").select("id, formule_id, parcours, level_id, concours_id, specialite_id, subject_id, prix_xof").order("id"),
    admin.from("special_reductions").select("*").order("id"),
    admin.from("concours_matieres").select("id, concours_id, specialite_id, subject_id").order("id"),
    admin.from("special_agents").select("subject_id, agent_id"),
    admin.from("subjects").select("id, nom:name").order("name"),
    admin.from("levels").select("id, nom:name").order("position"),
    admin.from("concours").select("id, nom, source_url, verifie_le, specialites:concours_specialites!concours_specialites_concours_id_fkey(id, nom)").order("position"),
    admin.from("ai_agents").select("id, nom:name").eq("department", "pedagogie").eq("for_students", true).order("position"),
    admin.from("special_commandes").select("payment_id, client_id, total_xof, parcours, annulee_le, motif, cree_le, devis, paiement:payments!special_commandes_payment_id_fkey!inner(status, amount_xof, credit_xof, provider)").eq("paiement.status", "success").order("cree_le", { ascending: false }).limit(50),
    admin.from("special_abonnements").select("id", { count: "exact", head: true }).lte("debut", maintenant).gt("fin", maintenant).is("annule_le", null),
    admin.from("level_subjects").select("level_id", { count: "exact", head: true }),
  ]);
  if (lectures.some((l) => l.error) || !lectures[0].data) {
    return <main className="tdb"><h2>LEI Spécial</h2><p className="tdb-vide">LEI Spécial n’est pas encore installé dans la base ou ne répond pas.</p></main>;
  }
  const config = lectures[0].data;
  const formules = lectures[1].data as Formule[];
  const tarifs = lectures[2].data!;
  const reductions = lectures[3].data!;
  const matieresConcours = lectures[4].data!;
  const agentsParMatiere = lectures[5].data!;
  const matieres = lectures[6].data as Ligne[];
  const classes = lectures[7].data as Ligne[];
  const concours = lectures[8].data as unknown as Concours[];
  const agents = lectures[9].data as unknown as { id: string; nom: string }[];
  const commandes = lectures[10].data as unknown as Commande[];
  const actifs = lectures[11].count ?? 0;
  const matieresDeClasse = lectures[12].count ?? 0;

  const nom = (liste: Ligne[], id: number | null, vide: string) => (id === null ? vide : liste.find((l) => l.id === id)?.nom ?? "?");
  const nomSpecialite = (id: number | null) => concours.flatMap((c) => c.specialites).find((s) => s.id === id)?.nom;
  const portee = (t: { parcours: string; level_id: number | null; concours_id: number | null; specialite_id: number | null }) =>
    t.parcours === "scolaire" ? nom(classes, t.level_id, "Toutes les classes")
      : `${nom(concours, t.concours_id, "Tous les concours")}${t.specialite_id ? ` (${nomSpecialite(t.specialite_id)})` : ""}`;
  const verifies = concours.filter((c) => c.source_url && c.verifie_le);
  const encaisse = commandes.filter((c) => !c.annulee_le && c.paiement.provider !== "parrainage").reduce((t, c) => t + c.paiement.amount_xof, 0);

  return (
    <main className="tdb">
      <header className="tdb-entete">
        <div><p className="admin-eyebrow">VENTES</p><h2>LEI Spécial</h2><p>Abonnements par matière pour les élèves et les candidats. Le prix est toujours calculé par le serveur.</p></div>
        <span className={`pay-badge ${config.vente_ouverte ? "is-ok" : "is-echec"}`}>{config.vente_ouverte ? "En vente" : "Vente fermée"}</span>
      </header>
      {ok && <p className="site-settings-success" role="status">{ok}</p>}
      {erreur && <p className="site-settings-error" role="alert">{erreur}</p>}

      <div className="tdb-grille">
        <div className="tdb-carte"><p className="tdb-carte-titre">Matières actives</p><p className="tdb-carte-valeur">{actifs}</p></div>
        <div className="tdb-carte tdb-vente"><p className="tdb-carte-titre">Encaissé, 50 dernières ventes</p><p className="tdb-carte-valeur">{montant(encaisse)}</p></div>
        <div className="tdb-carte"><p className="tdb-carte-titre">Tarifs définis</p><p className="tdb-carte-valeur">{tarifs.length}</p></div>
      </div>

      <section className="tdb-panneau">
        <h3>Ouverture à la vente</h3>
        <p className="tdb-note">Ouvrez la vente seulement quand les cours et les tuteurs des matières proposées fonctionnent réellement.</p>
        {matieresDeClasse === 0 && <p className="site-settings-error">Aucune matière n’est reliée à une classe. <Link href="/admin/classes" className="underline">Reliez-les dans Classes et matières</Link> pour proposer LEI Spécial aux élèves.</p>}
        <form action={reglerVente} className="mt-3 grid gap-3">
          <label className="couv-case"><input type="checkbox" name="vente_ouverte" defaultChecked={config.vente_ouverte} /><span><strong>Vente ouverte</strong><small>Décochée : personne ne peut commander. Les abonnements actifs continuent.</small></span></label>
          <label className="couv-case"><input type="checkbox" name="abonnement_general_requis" defaultChecked={config.abonnement_general_requis} /><span><strong>Abonnement général exigé</strong><small>Décochée : LEI Spécial s’achète seul.</small></span></label>
          <button className="btn btn-primaire justify-self-start">Enregistrer</button>
        </form>
      </section>

      <section className="tdb-panneau">
        <h3>Ce que LEI Spécial ouvre</h3>
        <p className="tdb-note">Les mêmes systèmes et les mêmes règles que l’offre générale, mais seulement dans les matières payées. L’offre générale ne change pas.</p>
        <form action={reglerSystemes} className="mt-3 grid gap-3">
          {SYSTEMES.map(([cle, titre, aide]) => (
            <label key={cle} className="couv-case"><input type="checkbox" name={cle} defaultChecked={config[cle]} /><span><strong>{titre}</strong><small>{aide}</small></span></label>
          ))}
          <button className="btn btn-primaire justify-self-start">Enregistrer</button>
        </form>
      </section>

      <Suivi matieres={matieres} classes={classes} />

      <section className="tdb-panneau">
        <h3>Formules</h3>
        <p className="tdb-note">Pour chaque matière, l’élève choisit Gratuit, Standard ou Premium. Une formule fixe le niveau, la durée et les séances. Gratuit n’a pas de formule : c’est le compte gratuit.</p>
        <ul className="mt-2 grid gap-1 text-sm">
          <li><strong>Gratuit :</strong> les mêmes limites que l’offre Gratuit, aucun paiement.</li>
          <li><strong>Standard :</strong> les contenus Standard de la matière.</li>
          <li><strong>Premium :</strong> tous les contenus de la matière, et des explications plus longues pendant les cours.</li>
        </ul>
        <p className="tdb-note">Les questions par jour se règlent dans chaque formule. Elles valent pour toute la journée, pas pour chaque matière : la plus grande limite de l’élève compte. Changer une formule ne change pas les abonnements déjà payés.</p>
        {formules.map((f) => <details key={f.id} className="mt-2"><summary className="cursor-pointer">{f.nom} · {NOMS_NIVEAUX[f.niveau]} · {f.duree_jours} jours · {f.seances} séances de {f.minutes} minutes · {f.questions_jour} questions par jour{f.active ? "" : " · masquée"}</summary><FormFormule f={f} /></details>)}
        <details className="mt-3" open={formules.length === 0}><summary className="cursor-pointer font-bold">Nouvelle formule</summary><FormFormule key={formules.length} /></details>
      </section>

      <section className="tdb-panneau">
        <h3>Tarifs par matière</h3>
        <p className="tdb-note">Le tarif le plus précis l’emporte. Sans tarif, la matière n’est pas proposée.</p>
        <NoteTaux taux={taux} />
        {tarifs.map((t) => (
          <div key={t.id} className="mt-2 flex flex-wrap items-center gap-3 text-sm">
            <span className="flex-1">{t.parcours === "scolaire" ? "Scolaire" : "Concours"} · {portee(t)} · {nom(matieres, t.subject_id, "Toutes les matières")} · {nom(formules, t.formule_id, "")}</span>
            <form action={changerPrix} className="flex items-center gap-2"><input type="hidden" name="id" value={t.id} /><ChampMontant key={t.prix_xof} name="prix_xof" xof={t.prix_xof} taux={taux?.fcfa ?? null} libelle="Prix" min={200} pas={5} requis className="w-28 rounded border p-2" /><button className="underline">Changer</button></form>
            <Supprimer type="tarif" id={t.id} nom={`${portee(t)}, ${montant(t.prix_xof)}`} />
          </div>
        ))}
        {formules.length === 0 ? <p className="tdb-vide">Créez d’abord une formule.</p> : (
          <form action={ajouterTarif} className={GRILLE} key={`t${tarifs.length}`}>
            <label className="text-sm">Pour
              <select name="portee" required className={CHAMP}>
                <option value="scolaire">Toutes les classes</option>
                {classes.map((c) => <option key={c.id} value={`scolaire:${c.id}`}>{c.nom}</option>)}
                <option value="concours">Tous les concours</option>
                {concours.flatMap((c) => [<option key={c.id} value={`concours:${c.id}`}>{c.nom}</option>, ...c.specialites.map((s) => <option key={`${c.id}-${s.id}`} value={`concours:${c.id}:${s.id}`}>{c.nom} ({s.nom})</option>)])}
              </select>
            </label>
            <label className="text-sm">Matière<select name="subject_id" className={CHAMP}><option value="">Toutes</option>{matieres.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}</select></label>
            <label className="text-sm">Formule<select name="formule_id" required className={CHAMP}>{formules.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}</select></label>
            <label className="text-sm">Prix<ChampMontant name="prix_xof" xof={null} taux={taux?.fcfa ?? null} libelle="Prix" min={200} pas={5} requis className={CHAMP} /></label>
            <button className={BOUTON}>Ajouter le tarif</button>
          </form>
        )}
      </section>

      <section className="tdb-panneau">
        <h3>Réductions et promotions</h3>
        <p className="tdb-note">La réduction la plus forte s’applique. Elles ne se cumulent pas.</p>
        {reductions.map((r) => <div key={r.id} className="mt-2 flex flex-wrap items-center gap-3 text-sm"><span className="flex-1">{r.nom} · −{Number(r.pct)} % dès {r.min_matieres} matière(s){r.parcours ? ` · ${r.parcours}` : ""}{r.debut ? ` · du ${r.debut}` : ""}{r.fin ? ` · au ${r.fin}` : ""}</span><Supprimer type="reduction" id={r.id} nom={r.nom} /></div>)}
        <form action={ajouterReduction} className={GRILLE} key={`r${reductions.length}`}>
          <label className="text-sm">Nom<input name="nom" required minLength={2} maxLength={60} className={CHAMP} /></label>
          <label className="text-sm">Réduction (%)<input name="pct" type="number" required min={0.5} max={90} step={0.5} className={CHAMP} /></label>
          <label className="text-sm">À partir de (matières)<input name="min_matieres" type="number" required min={1} max={20} defaultValue={2} className={CHAMP} /></label>
          <label className="text-sm">Parcours<select name="parcours" className={CHAMP}><option value="">Tous</option><option value="scolaire">Scolaire</option><option value="concours">Concours</option></select></label>
          <label className="text-sm">Du (facultatif)<input name="debut" type="date" className={CHAMP} /></label>
          <label className="text-sm">Au (facultatif)<input name="fin" type="date" className={CHAMP} /></label>
          <button className={BOUTON}>Ajouter</button>
        </form>
      </section>

      <section className="tdb-panneau">
        <h3>Matières des concours</h3>
        <p className="tdb-note">Seuls les concours dont la source officielle est vérifiée peuvent recevoir des matières.</p>
        {matieresConcours.map((m) => <div key={m.id} className="mt-2 flex flex-wrap items-center gap-3 text-sm"><span className="flex-1">{nom(concours, m.concours_id, "")}{m.specialite_id ? ` (${nomSpecialite(m.specialite_id)})` : ""} · {nom(matieres, m.subject_id, "")}</span><Supprimer type="matiere" id={m.id} nom={nom(matieres, m.subject_id, "")} /></div>)}
        {verifies.length === 0 ? <p className="tdb-vide">Aucun concours vérifié. <Link href="/admin/concours" className="underline">Ajouter une source officielle</Link></p> : (
          <form action={ajouterMatiereConcours} className={GRILLE} key={`m${matieresConcours.length}`}>
            <label className="text-sm">Concours<select name="concours" required className={CHAMP}>{verifies.flatMap((c) => [<option key={c.id} value={c.id}>{c.nom}</option>, ...c.specialites.map((s) => <option key={`${c.id}-${s.id}`} value={`${c.id}:${s.id}`}>{c.nom} ({s.nom})</option>)])}</select></label>
            <label className="text-sm">Matière<select name="subject_id" required className={CHAMP}>{matieres.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}</select></label>
            <button className={BOUTON}>Ajouter</button>
          </form>
        )}
      </section>

      <section className="tdb-panneau">
        <h3>Agent attribué à chaque matière</h3>
        <p className="tdb-note">L’utilisateur ne choisit jamais son agent. Sans règle, son tuteur principal assure la matière.</p>
        {matieres.map((m) => {
          const agent = agentsParMatiere.find((a) => a.subject_id === m.id)?.agent_id ?? "";
          return (
            <form key={`${m.id}-${agent}`} action={reglerAgent} className="mt-2 flex flex-wrap items-center gap-3 text-sm">
              <input type="hidden" name="subject_id" value={m.id} /><span className="flex-1">{m.nom}</span>
              <select name="agent_id" defaultValue={agent} aria-label={`Agent pour ${m.nom}`} className="rounded border p-2"><option value="">Tuteur principal</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}</select>
              <button className="underline">Enregistrer</button>
            </form>
          );
        })}
      </section>

      <section className="tdb-panneau">
        <h3>Dernières ventes</h3>
        {commandes.length === 0 ? <p className="tdb-vide">Aucune vente.</p> : commandes.map((c) => (
          <div key={c.payment_id} className="mt-3 grid gap-2 border-t pt-3 text-sm">
            <span>{new Date(c.cree_le).toLocaleDateString("fr-FR")} · {c.devis.lignes.map((l) => l.nom).join(", ")} · {montant(c.total_xof)}{c.paiement.credit_xof > 0 ? `, dont ${montant(c.paiement.credit_xof)} en récompenses` : c.paiement.provider === "parrainage" ? ", payé en récompenses" : ""}{c.annulee_le ? ` · annulée : ${c.motif}` : ""}</span>
            {!c.annulee_le && (
              <form action={annulerCommande} className="flex flex-wrap gap-2">
                <input type="hidden" name="payment_id" value={c.payment_id} />
                <input name="motif" required minLength={4} maxLength={200} placeholder="Motif ou référence du remboursement" className="flex-1 rounded border p-2" />
                <BoutonConfirme message="Annuler cette commande ? Les droits sont retirés et la commission annulée. Le remboursement de l’argent reste à faire par vous." className="text-red-700 underline">Annuler la commande</BoutonConfirme>
              </form>
            )}
          </div>
        ))}
      </section>
    </main>
  );
}
