"use client";

import { startTransition, useActionState, useState } from "react";
import { lireQuiz } from "@/lib/quiz";
import { enregistrerQuiz } from "./actions";

type Choix = { id: number; name: string };

const MODELE = `Combien font 2 + 3 ?
- 4
* 5
- 6
> 2 + 3 = 5 : on compte trois après 2.
# Addition`;

export default function FormulaireQuiz({
  niveaux,
  matieres,
  quiz,
}: {
  niveaux: Choix[];
  matieres: Choix[];
  quiz?: { id: string; title: string; level_id: number; subject_id: number; texte: string };
}) {
  const [etat, action, enCours] = useActionState(enregistrerQuiz, { erreurs: [] });
  // Champs contrôlés : rien n'est effacé quand le serveur signale une erreur.
  const [titre, setTitre] = useState(quiz?.title ?? "");
  const [niveau, setNiveau] = useState(String(quiz?.level_id ?? ""));
  const [matiere, setMatiere] = useState(String(quiz?.subject_id ?? ""));
  const [texte, setTexte] = useState(quiz?.texte ?? "");
  const lu = texte.trim() ? lireQuiz(texte) : null;
  const s = lu && lu.questions.length > 1 ? "s" : "";

  return (
    <form
      // Pas d'attribut action : React viderait les listes déroulantes après une erreur.
      onSubmit={(e) => {
        e.preventDefault();
        const donnees = new FormData(e.currentTarget);
        startTransition(() => action(donnees));
      }}
      className="grid gap-3 rounded-lg border bg-white p-4 sm:grid-cols-2"
    >
      <input type="hidden" name="id" value={quiz?.id ?? ""} />
      <label className="grid gap-1 text-sm font-semibold sm:col-span-2">
        Titre du quiz
        <input
          name="title"
          value={titre}
          onChange={(e) => setTitre(e.target.value)}
          required
          maxLength={120}
          placeholder="Ex : Théorème de Thalès"
          className="rounded border p-3 font-normal"
        />
      </label>
      <label className="grid gap-1 text-sm font-semibold">
        Classe
        <select name="level_id" value={niveau} onChange={(e) => setNiveau(e.target.value)} required className="rounded border p-3 font-normal">
          <option value="" disabled>Choisir</option>
          {niveaux.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-semibold">
        Matière
        <select name="subject_id" value={matiere} onChange={(e) => setMatiere(e.target.value)} required className="rounded border p-3 font-normal">
          <option value="" disabled>Choisir</option>
          {matieres.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </label>
      <div className="min-w-0 rounded-lg bg-slate-50 p-3 text-sm text-slate-700 sm:col-span-2">
        <p className="font-semibold">Comment écrire les questions</p>
        <p className="mt-1">
          Laissez une ligne vide entre deux questions. Mettez <b>*</b> devant la bonne réponse, <b>-</b> devant les
          autres, <b>&gt;</b> devant l’explication et <b>#</b> devant la notion à revoir. Une formule s’écrit entre deux
          signes $. Les réponses sont mélangées automatiquement.
        </p>
        <pre className="mt-2 overflow-x-auto rounded border bg-white p-3">{MODELE}</pre>
      </div>
      <label className="grid gap-1 text-sm font-semibold sm:col-span-2">
        Questions
        <textarea
          name="questions"
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          rows={16}
          required
          className="rounded border p-3 font-mono font-normal"
        />
      </label>
      {lu ? (
        <p aria-live="polite" className={`text-sm sm:col-span-2 ${lu.erreurs.length ? "text-red-700" : "text-emerald-700"}`}>
          {lu.erreurs[0] ?? `${lu.questions.length} question${s} prête${s}.`}
        </p>
      ) : null}
      {etat.erreurs.length > 0 ? (
        <ul role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700 sm:col-span-2">
          {etat.erreurs.map((e) => <li key={e}>{e}</li>)}
        </ul>
      ) : null}
      <button
        disabled={enCours}
        className="rounded-lg bg-emerald-600 p-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 sm:col-span-2"
      >
        {enCours ? "Enregistrement…" : quiz ? "Enregistrer les modifications" : "Enregistrer en brouillon"}
      </button>
    </form>
  );
}
