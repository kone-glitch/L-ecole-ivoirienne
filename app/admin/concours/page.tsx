import Link from "next/link";
import BoutonConfirme from "@/app/BoutonConfirme";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { listerConcours, type Categorie, type Concours } from "@/lib/concours";
import { CONTROLES, NIVEAUX, nomPrepa, STATUTS, statutConcours, type SessionConcours } from "@/lib/concours/regles";
import { createAdminClient } from "@/lib/supabase/admin";
import { ajouterConcours, ajouterSpecialite, controlerSources, enregistrerCategorie, enregistrerConcours, enregistrerSession, ouvrirPrepa, reglerMaximum, supprimerCategorie, supprimerElement, validerProgramme } from "./actions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ICONES = ["sante", "enseignement", "administration", "securite", "statistique", "ingenierie", "agriculture", "metiers", "numerique", "arts", "justice", "general"];
const VEILLE = { premiere: "premier relevé enregistré", inchange: "aucun changement", change: "du nouveau à relire", injoignable: "page injoignable" };
type Veille = { concours_id: number; source_url: string; controle_le: string; etat: keyof typeof VEILLE; nouvelles: string[] };

const CHAMP = "mt-1 w-full rounded border p-2";
const BOUTON = "self-start rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700";

function Source({ url, date }: { url: string | null; date: string | null }) {
  return (
    <>
      <label className="text-sm">Lien de la source officielle (https)<input name="source_url" type="url" pattern="https://.*" defaultValue={url ?? ""} className={CHAMP} /></label>
      <label className="text-sm">Vérifié le<input name="verifie_le" type="date" defaultValue={date ?? ""} className={CHAMP} /></label>
    </>
  );
}

function Session({ concoursId, s }: { concoursId: number; s?: SessionConcours }) {
  return (
    <form action={enregistrerSession} className="grid gap-2 rounded border p-3 sm:grid-cols-2">
      <input type="hidden" name="concours_id" value={concoursId} />
      {s && <input type="hidden" name="id" value={s.id} />}
      <label className="text-sm">Session<input name="libelle" required minLength={2} maxLength={80} placeholder="Exemple : Session 2027" defaultValue={s?.libelle} className={CHAMP} /></label>
      <label className="text-sm">Statut officiel
        <select name="statut" defaultValue={s?.statut ?? "a_confirmer"} className={CHAMP}>{Object.entries(STATUTS).map(([id, nom]) => <option key={id} value={id}>{nom}</option>)}</select>
      </label>
      <label className="text-sm">Début des inscriptions<input name="debut" type="date" defaultValue={s?.debut ?? ""} className={CHAMP} /></label>
      <label className="text-sm">Date limite<input name="fin" type="date" defaultValue={s?.fin ?? ""} className={CHAMP} /></label>
      <label className="text-sm">Frais officiels (FCFA)<input name="frais_xof" inputMode="numeric" defaultValue={s?.frais_xof ?? ""} className={CHAMP} /></label>
      <Source url={s?.source_url ?? null} date={s?.verifie_le ?? null} />
      <button className={BOUTON}>{s ? "Enregistrer la session" : "Ajouter la session"}</button>
    </form>
  );
}

function Supprimer({ type, id, nom }: { type: "session" | "specialite"; id: number; nom: string }) {
  return (
    <form action={supprimerElement}>
      <input type="hidden" name="type" value={type} /><input type="hidden" name="id" value={id} />
      <BoutonConfirme message={`Supprimer « ${nom} » ?`} className="text-sm text-red-700 underline">Supprimer {nom}</BoutonConfirme>
    </form>
  );
}

// VICTOR : ce qui manque encore pour ouvrir, calculé par la base.
function Disponibilite({ c, matieres }: { c: Concours; matieres: string[] }) {
  const manque = Object.keys(CONTROLES).filter((k) => !c.controles[k]);
  return (
    <section className="mt-3 grid gap-2 rounded border p-3 text-sm">
      <h4 className="font-bold">VICTOR : {c.disponible ? "préparation disponible" : manque.length ? `${manque.length} condition(s) à remplir avant d’ouvrir` : "prête, en attente de ton accord"}</h4>
      <ul className="grid gap-1">{Object.entries(CONTROLES).map(([k, t]) => <li key={k}>{c.controles[k] ? "✅" : "🔒"} {t}</li>)}</ul>
      <p>Matières : {matieres.join(", ") || "aucune"}. <Link href="/admin/special" className="underline">Gérer les matières, tarifs et abonnements</Link> · <Link href="/admin/connaissances" className="underline">Gérer les leçons</Link> · <Link href="/admin/intelligence" className="underline">Gérer les agents</Link></p>
      <div className="flex flex-wrap gap-2">
        {!c.programme_valide_le && (
          <form action={validerProgramme}><input type="hidden" name="id" value={c.id} /><BoutonConfirme message="As-tu comparé les épreuves et les matières avec la source officielle ?" className="rounded border px-3 py-2 font-semibold">Valider le programme</BoutonConfirme></form>
        )}
        {c.prepa_ouverte ? (
          <form action={ouvrirPrepa}><input type="hidden" name="id" value={c.id} /><BoutonConfirme message={`Fermer « ${nomPrepa(c)} » ? Les candidats inscrits gardent leur espace.`} className="rounded border px-3 py-2 font-semibold text-red-700">Fermer la préparation</BoutonConfirme></form>
        ) : (
          <form action={ouvrirPrepa}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="ouvrir" value="1" /><button disabled={manque.length > 0} className={manque.length ? "cursor-not-allowed rounded-lg border px-4 py-2 font-semibold opacity-60" : BOUTON}>{manque.length ? "🔒 Ouvrir la préparation" : "Ouvrir la préparation"}</button></form>
        )}
      </div>
    </section>
  );
}

function Fiche({ c, agents, candidats, alertes, matieres, veille, categories }: {
  c: Concours; agents: { id: string; name: string; role_title: string }[]; candidats: number; alertes: number; matieres: string[]; veille?: Veille; categories: Categorie[];
}) {
  return (
    <details className="tdb-panneau">
      <summary className="cursor-pointer font-bold">{c.disponible ? "🟢" : "🔒"} {nomPrepa(c)} · {c.agent.name} · {c.publie ? "Publié" : "Non publié"} · {candidats} candidat(s) · {alertes} alerte(s){veille?.etat === "change" && " · 🔔 du nouveau"}</summary>
      <p className="tdb-vide mt-2">Statut affiché : {STATUTS[statutConcours(c.sessions)]}. Adresse : /concours/{c.slug}</p>
      {veille && (
        <div className="mt-2 rounded border p-3 text-sm">
          <p><strong>MERCURY</strong> : {VEILLE[veille.etat]}, contrôle du {new Date(veille.controle_le).toLocaleString("fr-FR", { timeZone: "Africa/Abidjan", dateStyle: "long", timeStyle: "short" })}. <a href={veille.source_url} target="_blank" rel="noopener noreferrer" className="underline">Ouvrir la source</a></p>
          {veille.nouvelles.length > 0 && <ul className="mt-2 list-disc pl-5">{veille.nouvelles.slice(0, 15).map((l) => <li key={l}>{l}</li>)}</ul>}
        </div>
      )}
      <Disponibilite c={c} matieres={matieres} />
      <form action={enregistrerConcours} className="mt-3 grid gap-3 sm:grid-cols-2">
        <input type="hidden" name="id" value={c.id} />
        <label className="text-sm">Intitulé de la préparation<input name="nom_prepa" required minLength={3} maxLength={80} defaultValue={nomPrepa(c)} className={CHAMP} /></label>
        <label className="text-sm">Domaine
          <select name="categorie_id" defaultValue={c.categorie?.id ?? ""} className={CHAMP}><option value="">Aucun</option>{categories.map((k) => <option key={k.id} value={k.id}>{k.nom}</option>)}</select>
        </label>
        <label className="text-sm">Intitulé officiel du concours<input name="nom" required minLength={3} maxLength={160} defaultValue={c.nom} className={CHAMP} /></label>
        <label className="text-sm">Organisme responsable<input name="organisme" maxLength={200} defaultValue={c.organisme ?? ""} className={CHAMP} /></label>
        <label className="text-sm">Tuteur attribué automatiquement
          <select name="agent_id" defaultValue={c.agent_id} className={CHAMP}>{agents.map((a) => <option key={a.id} value={a.id}>{a.name} : {a.role_title}</option>)}</select>
        </label>
        <label className="text-sm">Niveau demandé
          <select name="niveau" defaultValue={c.niveau ?? ""} className={CHAMP}><option value="">Non vérifié</option>{Object.entries(NIVEAUX).map(([id, nom]) => <option key={id} value={id}>{nom}</option>)}</select>
        </label>
        <label className="text-sm sm:col-span-2">Objectifs de la préparation<textarea name="objectifs" rows={2} maxLength={2000} defaultValue={c.objectifs ?? ""} className={CHAMP} /></label>
        <label className="text-sm">Diplômes requis<textarea name="diplomes" rows={3} maxLength={2000} defaultValue={c.diplomes ?? ""} className={CHAMP} /></label>
        <label className="text-sm">Conditions d’admission<textarea name="conditions" rows={3} maxLength={4000} defaultValue={c.conditions ?? ""} className={CHAMP} /></label>
        <label className="text-sm">Épreuves<textarea name="epreuves" rows={3} maxLength={4000} defaultValue={c.epreuves ?? ""} className={CHAMP} /></label>
        <label className="text-sm">Documents nécessaires<textarea name="documents" rows={3} maxLength={4000} defaultValue={c.documents ?? ""} className={CHAMP} /></label>
        <label className="text-sm">Programme officiel (https)<input name="programme_url" type="url" pattern="https://.*" defaultValue={c.programme_url ?? ""} className={CHAMP} /></label>
        <Source url={c.source_url} date={c.verifie_le} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="publie" defaultChecked={c.publie} /> Publié dans le catalogue</label>
        <button className={BOUTON}>Enregistrer</button>
      </form>
      <h4 className="mt-5 font-bold">Sessions</h4>
      <div className="mt-2 grid gap-3">
        {c.sessions.map((s) => <div key={s.id} className="grid gap-1"><Session concoursId={c.id} s={s} /><Supprimer type="session" id={s.id} nom={s.libelle} /></div>)}
        <Session key={c.sessions.length} concoursId={c.id} />
      </div>
      <h4 className="mt-5 font-bold">Spécialités</h4>
      {c.specialites.map((s) => <div key={s.id} className="mt-2 flex flex-wrap items-center gap-3 text-sm"><span>{s.nom}</span><Supprimer type="specialite" id={s.id} nom={s.nom} /></div>)}
      <form action={ajouterSpecialite} key={`s${c.specialites.length}`} className="mt-2 flex flex-wrap items-end gap-2">
        <input type="hidden" name="concours_id" value={c.id} />
        <label className="flex-1 text-sm">Nouvelle spécialité<input name="nom" required minLength={2} maxLength={120} className={CHAMP} /></label>
        <button className={BOUTON}>Ajouter</button>
      </form>
    </details>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; ok?: string }> }) {
  await requirePrincipalAdmin();
  const { erreur, ok } = await searchParams;
  const admin = createAdminClient();
  const [concours, agents, reglages, categories, veilles, parcours, alertes, matieres] = await Promise.all([
    listerConcours(true),
    admin.from("ai_agents").select("id, name, role_title").eq("department", "concours").eq("for_students", true).order("position"),
    admin.from("concours_reglages").select("max_parcours").maybeSingle(),
    admin.from("concours_categories").select("id, nom, icone, position").order("position").order("nom"),
    admin.from("concours_veille").select("concours_id, source_url, controle_le, etat, nouvelles"),
    admin.from("parcours_concours").select("concours_id").eq("actif", true),
    admin.from("prepa_alertes").select("concours_id"),
    admin.from("concours_matieres").select("concours_id, subjects(name)"),
  ]);
  const compter = (lignes: { concours_id: unknown }[] | null, id: number) => (lignes ?? []).filter((l) => l.concours_id === id).length;
  return (
    <div className="tdb">
      <div className="tdb-entete"><div>
        <p className="admin-eyebrow">CONTENUS</p><h2>Prépa Concours</h2>
        <p>Le statut officiel d’un concours et l’ouverture de notre préparation sont séparés. Chaque concours détermine le tuteur du candidat. Aucune date, aucuns frais ni condition ne s’enregistrent sans source officielle.</p>
      </div></div>
      {erreur && <p role="alert" className="rounded bg-red-50 p-3 text-red-700">{erreur}</p>}
      {ok && <p role="status" className="rounded bg-emerald-50 p-3 text-emerald-700">{ok}</p>}
      {!concours || agents.error || reglages.error || categories.error || veilles.error ? <p className="tdb-vide">Le module concours n’est pas encore installé dans la base ou ne répond pas.</p> : (
        <>
          <div className="tdb-deux">
            <form action={ajouterConcours} className="tdb-panneau"><h3>Ajouter une préparation</h3>
              <label className="text-sm">Intitulé officiel du concours<input name="nom" required minLength={3} maxLength={160} className={CHAMP} /></label><button className={BOUTON}>Ajouter</button>
            </form>
            <form action={reglerMaximum} className="tdb-panneau"><h3>Concours par candidat</h3>
              <label className="text-sm">Nombre maximum en même temps<input name="max_parcours" type="number" min={1} max={10} required defaultValue={reglages.data?.max_parcours ?? 1} className={CHAMP} /></label><button className={BOUTON}>Enregistrer</button>
            </form>
          </div>
          <form action={controlerSources} className="tdb-panneau"><h3>MERCURY : veille des sources officielles</h3>
            <p className="tdb-vide">MERCURY relit chaque page officielle enregistrée et te montre les lignes nouvelles. Il ne change jamais une fiche et ne consomme aucun crédit IA.</p>
            <button className={BOUTON}>Contrôler toutes les sources</button>
          </form>
          <details className="tdb-panneau"><summary className="cursor-pointer font-bold">Domaines ({categories.data?.length ?? 0})</summary>
            <div className="mt-3 grid gap-2">
              {[...(categories.data ?? []), null].map((k) => (
                <div key={k?.id ?? `nouveau-${categories.data?.length}`} className="flex flex-wrap items-end gap-2">
                  <form action={enregistrerCategorie} className="flex flex-1 flex-wrap items-end gap-2">
                    {k && <input type="hidden" name="id" value={k.id} />}
                    <label className="min-w-40 flex-1 text-sm">{k ? "Nom" : "Nouveau domaine"}<input name="nom" required minLength={3} maxLength={60} defaultValue={k?.nom} className={CHAMP} /></label>
                    <label className="text-sm">Icône<select name="icone" defaultValue={k?.icone ?? "general"} className={CHAMP}>{ICONES.map((i) => <option key={i}>{i}</option>)}</select></label>
                    <label className="w-20 text-sm">Ordre<input name="position" type="number" min={0} max={999} required defaultValue={k?.position ?? 200} className={CHAMP} /></label>
                    <button className={BOUTON}>{k ? "Enregistrer" : "Ajouter"}</button>
                  </form>
                  {k && <form action={supprimerCategorie}><input type="hidden" name="id" value={k.id} /><BoutonConfirme message={`Supprimer le domaine « ${k.nom} » ? Ses préparations restent dans le catalogue, sans domaine.`} className="text-sm text-red-700 underline">Supprimer</BoutonConfirme></form>}
                </div>
              ))}
            </div>
          </details>
          {concours.map((c) => (
            <Fiche key={c.id} c={c} agents={agents.data ?? []} candidats={compter(parcours.data, c.id)} alertes={compter(alertes.data, c.id)} categories={categories.data ?? []}
              veille={(veilles.data as Veille[] | null)?.find((v) => v.concours_id === c.id)}
              matieres={[...new Set((matieres.data ?? []).filter((m) => m.concours_id === c.id).map((m) => (m.subjects as unknown as { name: string } | null)?.name ?? ""))]} />
          ))}
        </>
      )}
    </div>
  );
}
