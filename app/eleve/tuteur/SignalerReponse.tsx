"use client";

import { useActionState, useId } from "react";
import { MOTIFS_SIGNALEMENT } from "@/lib/signalements-tuteur";
import { signalerReponse } from "./signalement-actions";

export default function SignalerReponse({ conversation, reponse }: { conversation: string; reponse: string }) {
  const id = useId();
  const [etat, action, pending] = useActionState(signalerReponse, { ok: false, message: "" });
  return (
    <details className="mt-2">
      <summary className="w-fit cursor-pointer rounded px-1 py-2 font-medium text-emerald-900 hover:underline focus-visible:outline-2">
        Signaler cette réponse
      </summary>
      {etat.ok ? <p role="status" className="py-2">{etat.message}</p> : (
        <form action={action} className="grid max-w-sm gap-2 rounded-lg border border-slate-200 p-3">
          <input type="hidden" name="c" value={conversation} />
          <input type="hidden" name="m" value={reponse} />
          <label htmlFor={id}>Quel est le problème ?</label>
          <select id={id} required name="motif" defaultValue="" className="min-h-11 rounded border border-slate-300 bg-white px-2 text-sm">
            <option value="" disabled>Choisir un motif</option>
            {Object.entries(MOTIFS_SIGNALEMENT).map(([v, texte]) => <option key={v} value={v}>{texte}</option>)}
          </select>
          <p className="text-slate-700">Seule cette réponse et le motif seront examinés. En cas de danger immédiat, parle tout de suite à un adulte de confiance.</p>
          <button disabled={pending} className="student-button student-button-secondary justify-self-start">
            {pending ? "Envoi…" : "Envoyer le signalement"}
          </button>
          {etat.message ? <p role="alert" className="text-red-800">{etat.message}</p> : null}
        </form>
      )}
    </details>
  );
}
