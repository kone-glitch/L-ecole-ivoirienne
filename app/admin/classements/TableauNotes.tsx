"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";
import { enregistrerTableau } from "./actions";

export type ColonneNotes = { id: number; nom: string; giga: { id: string; titre: string; envoye: boolean } | null };
export type LigneNotes = {
  id: string;
  nom: string;
  inscription: string;
  cases: { suit: boolean; moyenne: string | null; /** null : rien à saisir ici. */ saisie: string | null }[];
  moyenne: string;
  rang: string;
};

export default function TableauNotes({ colonnes, lignes, modifiable }: { colonnes: ColonneNotes[]; lignes: LigneNotes[]; modifiable: boolean }) {
  const [etat, action, enCours] = useActionState(enregistrerTableau, { erreur: "", ok: "" });
  const gigas = colonnes.filter((c) => c.giga);
  return (
    // Pas d'attribut action : React viderait les cases après une erreur.
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const donnees = new FormData(e.currentTarget);
        startTransition(() => action(donnees));
      }}
    >
      <div className="overflow-x-auto rounded-lg border bg-white">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b align-bottom">
              <th scope="col" className="sticky left-0 z-10 bg-white px-3 py-3">Élève</th>
              {colonnes.map((c) => (
                <th key={c.id} scope="col" className="px-3 py-3">
                  {c.nom}
                  {c.giga ? <small className="block font-normal text-slate-600">Giga à noter</small> : null}
                </th>
              ))}
              <th scope="col" className="px-3 py-3">Moyenne</th>
              <th scope="col" className="px-3 py-3">Rang</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {lignes.map((l) => (
              <tr key={l.id}>
                <td className="sticky left-0 z-10 min-w-32 bg-white px-3 py-2 font-semibold">
                  {l.nom}
                  <small className="block font-normal text-slate-600">{l.inscription}</small>
                </td>
                {l.cases.map((v, i) => {
                  const c = colonnes[i];
                  return (
                    <td key={c.id} className="px-3 py-2">
                      {!v.suit ? (
                        <span className="text-slate-500" aria-label={`Pas inscrit en ${c.nom}`}>✗</span>
                      ) : (
                        <>
                          {c.giga && v.saisie !== null && modifiable ? (
                            <input
                              name={`note-${c.giga.id}-${l.id}`}
                              defaultValue={v.saisie}
                              inputMode="decimal"
                              maxLength={5}
                              placeholder="/20"
                              aria-label={`Giga examen de ${c.nom}, note de ${l.nom} sur 20`}
                              className="w-16 rounded border p-2 text-right"
                            />
                          ) : null}
                          <span className="block">{v.moyenne ?? "–"}</span>
                        </>
                      )}
                    </td>
                  );
                })}
                <td className="px-3 py-2 font-semibold">{l.moyenne}</td>
                <td className="px-3 py-2">{l.rang}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {gigas.length && modifiable ? (
        <div className="mt-3 text-sm">
          <button disabled={enCours} className="rounded bg-emerald-600 px-4 py-3 font-semibold text-white disabled:opacity-60">
            {enCours ? "Calcul…" : "Enregistrer et calculer les moyennes"}
          </button>
          {etat.erreur ? <p role="alert" className="mt-2 text-red-700">{etat.erreur}</p> : null}
          {etat.ok ? <p role="status" className="mt-2 text-emerald-700">{etat.ok}</p> : null}
          <p className="mt-3 text-slate-600">
            La case est la note du giga examen ; dessous, la moyenne de la matière. Case vide : pas de copie. Les élèves ne voient rien tant que
            vous n’envoyez pas les notes :
          </p>
          <ul className="mt-1 list-disc pl-5">
            {gigas.map((c) => (
              <li key={c.id}>
                <Link href={`/admin/quiz/${c.giga!.id}`} className="text-emerald-700 underline">{c.giga!.titre}</Link>{" "}
                ({c.giga!.envoye ? "notes envoyées" : "notes pas encore envoyées"})
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </form>
  );
}
