"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import { changerLien, enregistrerNotes } from "../actions";

const VIDE = { erreur: "", ok: "" };
type Etat = typeof VIDE;

function Message({ etat }: { etat: Etat }) {
  if (etat.erreur) return <p role="alert" className="mt-2 text-sm text-red-700">{etat.erreur}</p>;
  return etat.ok ? <p role="status" className="mt-2 text-sm text-emerald-700">{etat.ok}</p> : null;
}

// Pas d'attribut action sur les formulaires : React viderait les champs après une erreur.
const envoyer = (action: (d: FormData) => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const donnees = new FormData(e.currentTarget);
  startTransition(() => action(donnees));
};

export function ChangerLien({ id, lien }: { id: string; lien: string }) {
  const [etat, action, enCours] = useActionState(changerLien, VIDE);
  return (
    <form onSubmit={envoyer(action)}>
      <input type="hidden" name="id" value={id} />
      <label className="grid gap-1 text-sm font-semibold">
        Lien WhatsApp actuel
        <input type="url" name="lien" required defaultValue={lien} className="rounded border p-3 font-normal" />
      </label>
      <button disabled={enCours} className="mt-2 rounded bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-60">
        {enCours ? "Enregistrement…" : "Changer le lien"}
      </button>
      <Message etat={etat} />
    </form>
  );
}

type Eleve = { eleveId: string; nom: string; special: string | null; note: string };

function Liste({ eleves }: { eleves: Eleve[] }) {
  return (
    <ul className="divide-y rounded-lg border bg-white">
      {eleves.map((e) => (
        <li key={e.eleveId}>
          <label className="flex items-center justify-between gap-3 p-3 text-sm">
            <span className="min-w-0 break-words">
              {e.nom}{" "}
              {e.special ? <small className="ml-2 rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">{e.special}</small> : null}
            </span>
            <input
              name={`note-${e.eleveId}`}
              defaultValue={e.note}
              inputMode="decimal"
              maxLength={5}
              aria-label={`Note de ${e.nom} sur 20`}
              className="w-20 shrink-0 rounded border p-2 text-right"
            />
          </label>
        </li>
      ))}
    </ul>
  );
}

export function NotesGiga({ id, eleves, autres }: { id: string; eleves: Eleve[]; autres: Eleve[] }) {
  const [etat, action, enCours] = useActionState(enregistrerNotes, VIDE);
  if (!eleves.length && !autres.length) return <p className="text-sm text-slate-600">Aucun élève inscrit dans cette matière.</p>;
  return (
    <form onSubmit={envoyer(action)}>
      <input type="hidden" name="id" value={id} />
      <p className="mb-3 text-sm text-slate-600">Note sur 20. Laissez vide si l’élève n’a pas rendu de copie.</p>
      {eleves.length ? <Liste eleves={eleves} /> : null}
      {autres.length ? (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-semibold">Élèves sans abonnement en cours ({autres.length})</summary>
          <div className="mt-2">
            <Liste eleves={autres} />
          </div>
        </details>
      ) : null}
      <button disabled={enCours} className="mt-3 rounded-lg bg-emerald-600 px-4 py-3 font-semibold text-white disabled:opacity-60">
        {enCours ? "Enregistrement…" : "Enregistrer les notes"}
      </button>
      <Message etat={etat} />
    </form>
  );
}
