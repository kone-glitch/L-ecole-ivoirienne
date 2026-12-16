"use client";

import { startTransition, useActionState, useState } from "react";
import { lancerExamen } from "../actions";

export default function Lancement({
  id,
  giga,
  ouvre,
  ferme,
  communique,
  lien,
  classe,
}: {
  id: string;
  giga: boolean;
  ouvre: string;
  ferme: string;
  communique: string;
  lien: string;
  classe: string;
}) {
  const [etat, action, enCours] = useActionState(lancerExamen, { erreur: "" });
  const [texte, setTexte] = useState(communique);
  const champ = "rounded border p-3 font-normal";
  return (
    <form
      // Pas d'attribut action : React viderait les champs après une erreur.
      onSubmit={(e) => {
        e.preventDefault();
        const donnees = new FormData(e.currentTarget);
        startTransition(() => action(donnees));
      }}
      className="grid gap-3 rounded-lg border bg-white p-4 sm:grid-cols-2"
    >
      <input type="hidden" name="id" value={id} />
      <label className="grid gap-1 text-sm font-semibold">
        Ouverture
        <input type="datetime-local" name="ouvre" defaultValue={ouvre} className={champ} />
        <span className="font-normal text-slate-600">Vide : tout de suite.</span>
      </label>
      <label className="grid gap-1 text-sm font-semibold">
        Fermeture
        <input type="datetime-local" name="ferme" defaultValue={ferme} className={champ} />
        <span className="font-normal text-slate-600">Vide : à la fin de la durée. Après, plus personne ne peut composer.</span>
      </label>
      {giga ? (
        <label className="grid gap-1 text-sm font-semibold sm:col-span-2">
          Lien WhatsApp pour déposer les copies
          <input type="url" name="lien" required defaultValue={lien} placeholder="https://chat.whatsapp.com/… ou https://wa.me/225…" className={champ} />
          <span className="font-normal text-slate-600">
            Dans un groupe, chaque élève voit les copies des autres. Avec un lien wa.me, la copie arrive seulement chez vous. Vous pourrez changer ce lien pendant l’examen.
          </span>
        </label>
      ) : null}
      <label className="grid gap-1 text-sm font-semibold sm:col-span-2">
        Communiqué
        <textarea name="communique" value={texte} onChange={(e) => setTexte(e.target.value)} maxLength={1500} rows={5} className={champ} />
        <span className="font-normal text-slate-600">Affiché dans l’espace des élèves de la classe « {classe} ». Ne citez ni leçon ni chapitre.</span>
      </label>
      {etat.erreur ? <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700 sm:col-span-2">{etat.erreur}</p> : null}
      <button disabled={enCours} className="rounded-lg bg-emerald-600 p-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 sm:col-span-2">
        {enCours ? "Déverrouillage…" : "Déverrouiller l’examen"}
      </button>
    </form>
  );
}
