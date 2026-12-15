"use client";

import { useState } from "react";
import { MISSION_MAX } from "@/lib/ia/missions";
import { confierMission } from "./actions";

type Agent = { id: string; name: string; role_title: string; description: string };
type Message = { role: "user" | "assistant"; content: string };

export default function Mission({ agents, choisi }: { agents: Agent[]; choisi: string }) {
  const [id, setId] = useState(choisi);
  const [fils, setFils] = useState<Record<string, Message[]>>({});
  const [texte, setTexte] = useState("");
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);
  const agent = agents.find((a) => a.id === id) ?? agents[0];
  const fil = fils[agent.id] ?? [];

  async function envoyer(e: React.FormEvent) {
    e.preventDefault();
    const demande = texte.trim();
    if (!demande || occupe) return;
    const suite: Message[] = [...fil, { role: "user", content: demande }];
    setOccupe(true);
    setErreur("");
    try {
      const r = await confierMission(agent.id, suite);
      if (r.ok) {
        const reponse = r.tronque ? `${r.texte}\n\n[Réponse coupée : demande la suite.]` : r.texte;
        setFils((f) => ({ ...f, [agent.id]: [...suite, { role: "assistant", content: reponse }] }));
        setTexte("");
      } else setErreur(r.erreur);
    } catch {
      setErreur("La connexion a été coupée. Réessaie.");
    } finally {
      setOccupe(false);
    }
  }

  return (
    <div className="tdb-panneau">
      <label className="text-sm">
        Agent
        <select value={agent.id} disabled={occupe} onChange={(e) => { setId(e.target.value); setErreur(""); }} className="mt-1 w-full rounded border p-2">
          {agents.map((a) => <option key={a.id} value={a.id}>{a.name} : {a.role_title}</option>)}
        </select>
      </label>
      <p className="tdb-vide">{agent.description}</p>

      <div aria-live="polite" className="flex flex-col gap-3">
        {fil.map((m, i) => (
          <div key={i} className={`rounded-lg border p-3 text-sm ${m.role === "user" ? "bg-emerald-50" : "bg-white"}`}>
            <strong>{m.role === "user" ? "Toi" : agent.name}</strong>
            <p className="mt-1 whitespace-pre-wrap break-words">{m.content}</p>
          </div>
        ))}
        {occupe && <p className="tdb-vide">{agent.name} prépare sa réponse…</p>}
      </div>
      {erreur && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">{erreur}</p>}

      <form onSubmit={envoyer} className="flex flex-col gap-2">
        <label className="text-sm">
          Ta demande
          <textarea value={texte} onChange={(e) => setTexte(e.target.value)} maxLength={MISSION_MAX} rows={5} required className="mt-1 w-full rounded border p-2" />
        </label>
        <div className="flex flex-wrap gap-2">
          <button disabled={occupe} className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
            Envoyer à {agent.name}
          </button>
          {fil.length > 0 && (
            <button type="button" disabled={occupe} onClick={() => setFils((f) => ({ ...f, [agent.id]: [] }))} className="rounded-lg border px-4 py-2 font-semibold">
              Effacer la conversation
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
