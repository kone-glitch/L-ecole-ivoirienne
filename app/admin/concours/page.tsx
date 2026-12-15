import BoutonConfirme from "@/app/BoutonConfirme";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { listerConcours, type Concours } from "@/lib/concours";
import { NIVEAUX, STATUTS, statutConcours, type SessionConcours } from "@/lib/concours/regles";
import { createAdminClient } from "@/lib/supabase/admin";
import { ajouterConcours, ajouterSpecialite, enregistrerConcours, enregistrerSession, reglerMaximum, supprimerElement } from "./actions";

export const dynamic = "force-dynamic";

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

function Fiche({ c, agents, candidats }: { c: Concours; agents: { id: string; name: string; role_title: string }[]; candidats: number }) {
  return (
    <details className="tdb-panneau">
      <summary className="cursor-pointer font-bold">{c.nom} · {c.agent.name} · {c.publie ? "Publié" : "Non publié"} · {candidats} candidat(s)</summary>
      <p className="tdb-vide mt-2">Statut affiché : {STATUTS[statutConcours(c.sessions)]}. Adresse : /concours/{c.slug}</p>
      <form action={enregistrerConcours} className="mt-3 grid gap-3 sm:grid-cols-2">
        <input type="hidden" name="id" value={c.id} />
        <label className="text-sm">Intitulé officiel<input name="nom" required minLength={3} maxLength={160} defaultValue={c.nom} className={CHAMP} /></label>
        <label className="text-sm">Organisme responsable<input name="organisme" maxLength={200} defaultValue={c.organisme ?? ""} className={CHAMP} /></label>
        <label className="text-sm">Tuteur attribué automatiquement
          <select name="agent_id" defaultValue={c.agent_id} className={CHAMP}>{agents.map((a) => <option key={a.id} value={a.id}>{a.name} : {a.role_title}</option>)}</select>
        </label>
        <label className="text-sm">Niveau demandé
          <select name="niveau" defaultValue={c.niveau ?? ""} className={CHAMP}><option value="">Non vérifié</option>{Object.entries(NIVEAUX).map(([id, nom]) => <option key={id} value={id}>{nom}</option>)}</select>
        </label>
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
  const [concours, agents, reglages] = await Promise.all([
    listerConcours(true),
    admin.from("ai_agents").select("id, name, role_title").eq("department", "concours").eq("for_students", true).order("position"),
    admin.from("concours_reglages").select("max_parcours").maybeSingle(),
  ]);
  const candidats = await Promise.all((concours ?? []).map(async (c) =>
    (await admin.from("parcours_concours").select("id", { count: "exact", head: true }).eq("concours_id", c.id).eq("actif", true)).count ?? 0));
  return (
    <div className="tdb">
      <div className="tdb-entete"><div>
        <p className="admin-eyebrow">CONTENUS</p><h2>Concours</h2>
        <p>Chaque concours détermine le tuteur du candidat. Aucune date, aucuns frais ni condition ne s’enregistrent sans source officielle.</p>
      </div></div>
      {erreur && <p role="alert" className="rounded bg-red-50 p-3 text-red-700">{erreur}</p>}
      {ok && <p role="status" className="rounded bg-emerald-50 p-3 text-emerald-700">{ok}</p>}
      {!concours || agents.error || reglages.error ? <p className="tdb-vide">Le module concours n’est pas encore installé dans la base ou ne répond pas.</p> : (
        <>
          <div className="tdb-deux">
            <form action={ajouterConcours} className="tdb-panneau"><h3>Ajouter un concours</h3>
              <label className="text-sm">Intitulé<input name="nom" required minLength={3} maxLength={160} className={CHAMP} /></label><button className={BOUTON}>Ajouter</button>
            </form>
            <form action={reglerMaximum} className="tdb-panneau"><h3>Concours par candidat</h3>
              <label className="text-sm">Nombre maximum en même temps<input name="max_parcours" type="number" min={1} max={10} required defaultValue={reglages.data?.max_parcours ?? 1} className={CHAMP} /></label><button className={BOUTON}>Enregistrer</button>
            </form>
          </div>
          {concours.map((c, i) => <Fiche key={c.id} c={c} agents={agents.data ?? []} candidats={candidats[i]} />)}
        </>
      )}
    </div>
  );
}
