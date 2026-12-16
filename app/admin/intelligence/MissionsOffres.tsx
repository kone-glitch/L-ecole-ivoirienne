import { createAdminClient } from "@/lib/supabase/admin";
import { reglerMissionOffre } from "./actions";

const OFFRES = [
  { id: "gratuit", nom: "Gratuit", acces: "Cours gratuits seulement." },
  { id: "standard", nom: "Standard", acces: "Cours gratuits et Standard." },
  { id: "premium", nom: "Premium", acces: "Tous les cours." },
  { id: "special", nom: "Spécial", acces: "Élève inscrit matière par matière." },
];

/** Qui s'occupe de quel abonnement, et avec quelle tâche. */
export default async function MissionsOffres({ agents }: { agents: { id: string; name: string; role_title: string; enabled: boolean; ready: boolean; for_students: boolean; department: string }[] }) {
  const { data: missions } = await createAdminClient().from("ai_missions_offres").select("offre, agent_id, mission");
  if (!missions?.length) return null;
  const possibles = agents.filter((a) => a.for_students && a.ready && a.department === "pedagogie");
  return (
    <section className="tdb-panneau">
      <h3>Un agent par abonnement</h3>
      <p className="tdb-carte-aide">
        Choisissez l’agent et écrivez sa tâche. L’élève tombe tout seul sur l’agent de son abonnement. Un agent éteint est remplacé par ATHENA.
      </p>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {OFFRES.map((o) => {
          const m = missions.find((x) => x.offre === o.id);
          if (!m) return null;
          const agent = agents.find((a) => a.id === m.agent_id);
          return (
            <form key={`${o.id}-${m.agent_id}-${m.mission}`} action={reglerMissionOffre} className="grid content-start gap-3 rounded-lg border bg-white p-4">
              <input type="hidden" name="offre" value={o.id} />
              <div>
                <h4 className="font-bold">{o.nom}</h4>
                <p className="tdb-carte-aide">{o.acces}</p>
              </div>
              <label className="text-sm font-semibold">
                Agent
                <select name="agent" defaultValue={m.agent_id} className="mt-1 w-full rounded border p-2 font-normal">
                  {possibles.map((a) => <option key={a.id} value={a.id}>{a.name}, {a.role_title}{a.enabled ? "" : " (éteint)"}</option>)}
                </select>
              </label>
              {agent && !agent.enabled ? <p className="text-sm text-amber-900">{agent.name} est éteint pour le moment.</p> : null}
              <label className="text-sm font-semibold">
                Sa tâche
                <textarea name="mission" required minLength={10} maxLength={1000} rows={5} defaultValue={m.mission} className="mt-1 w-full rounded border p-2 font-normal" />
              </label>
              <button className="justify-self-start rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white">
                Enregistrer<span className="sr-only"> la tâche {o.nom}</span>
              </button>
            </form>
          );
        })}
      </div>
    </section>
  );
}
