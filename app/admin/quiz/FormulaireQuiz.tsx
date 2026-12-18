"use client";

import { startTransition, useActionState, useState } from "react";
import { lireQuiz } from "@/lib/quiz";
import ChoixClasseMatiere, { type LienMatiere } from "../ChoixClasseMatiere";
import { enregistrerQuiz } from "./actions";

type Choix = { id: number; name: string };

const MODELE = `Combien font 2 + 3 ?
- 4
* 5
- 6
> 2 + 3 = 5 : on compte trois après 2.
# Addition`;

const MODELE_EXAMEN = `= Exercice 1 : La tontine
Awa et 11 amies versent chacune 5 000 F par mois.
Chaque mois, l’une d’elles reçoit toute la somme.

Combien reçoit Awa quand vient son tour ?
* 60 000 F
- 55 000 F
- 65 000 F
> Elles sont 12 : 12 × 5 000 = 60 000 F.
# Proportionnalité
+ 1,5`;

export default function FormulaireQuiz({
  niveaux,
  matieres,
  liens,
  quiz,
}: {
  niveaux: Choix[];
  matieres: Choix[];
  liens: LienMatiere[];
  quiz?: { id: string; title: string; lecon: string; lecon_no?: number | null; level_id: number; subject_id: number; offre: string; duree: number | null; giga: boolean; devoir: boolean; chrono: number | null; ouvre: string | null; ferme: string | null; sujet: string; texte: string };
}) {
  const [etat, action, enCours] = useActionState(enregistrerQuiz, { erreurs: [] });
  // Champs contrôlés : rien n'est effacé quand le serveur signale une erreur.
  const [titre, setTitre] = useState(quiz?.title ?? "");
  const [lecon, setLecon] = useState(quiz?.lecon ?? "");
  const [offre, setOffre] = useState(quiz?.offre ?? "standard");
  const [genre, setGenre] = useState(quiz?.giga ? "giga" : quiz?.duree ? "examen" : quiz?.devoir ? "devoir" : "quiz");
  const chronometre = genre === "examen" || genre === "giga";
  const [chrono, setChrono] = useState(!quiz || Boolean(quiz.chrono));
  const [duree, setDuree] = useState(String(quiz?.duree ?? 60));
  const [texte, setTexte] = useState(quiz?.texte ?? "");
  const [sujet, setSujet] = useState(quiz?.sujet ?? "");
  const lu = genre !== "giga" && texte.trim() ? lireQuiz(texte) : null;
  const points = lu?.questions.reduce((n, q) => n + (q.points ?? 1), 0) ?? 0;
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
        Titre
        <input
          name="title"
          value={titre}
          onChange={(e) => setTitre(e.target.value)}
          required
          maxLength={120}
          placeholder={!chronometre ? "Ex : Théorème de Thalès" : "Ex : Examen blanc n° 1"}
          className="rounded border p-3 font-normal"
        />
        {chronometre ? (
          <span className="font-normal text-slate-600">Ne citez ni leçon ni chapitre : les élèves voient ce titre avant l’épreuve.</span>
        ) : null}
      </label>
      <ChoixClasseMatiere
        niveaux={niveaux}
        matieres={matieres}
        liens={liens}
        vides={["Choisir", "Choisir"]}
        matiereRequise
        niveauInitial={quiz?.level_id}
        matiereInitiale={quiz?.subject_id}
        etiquette="grid gap-1 text-sm font-semibold"
        select="rounded border p-3 font-normal"
      />
      <label className="grid gap-1 text-sm font-semibold">
        Type
        <select name="genre" value={genre} onChange={(e) => setGenre(e.target.value)} className="rounded border p-3 font-normal">
          <option value="quiz">Quiz, sans limite de temps</option>
          <option value="devoir">Devoir (QCM), coefficient 2</option>
          <option value="examen">Examen blanc chronométré</option>
          <option value="giga">Giga examen, copie sur WhatsApp</option>
        </select>
      </label>
      <label className="grid gap-1 text-sm font-semibold">
        Abonnement
        <select name="offre" value={offre} onChange={(e) => setOffre(e.target.value)} className="rounded border p-3 font-normal">
          <option value="standard">Sujet Standard : tous les abonnés</option>
          <option value="premium">Sujet Premium : Premium et Spécial</option>
        </select>
      </label>
      {!chronometre ? (
        <div className="grid gap-1 text-sm font-semibold sm:col-span-2">
          <label className="grid gap-1">
          Leçon (facultatif)
          <input
            name="lecon"
            value={lecon}
            onChange={(e) => setLecon(e.target.value)}
            maxLength={120}
            placeholder="Ex : Leçon 3, les triangles semblables"
            className="rounded border p-3 font-normal"
          />
          </label>
          <span className="font-normal text-slate-600">Les élèves la voient sous le titre.</span>
          <label className="grid gap-1">
          <span>Numéro de leçon (facultatif)</span>
          <input name="lecon_no" type="number" min={1} max={200} step={1} defaultValue={quiz?.lecon_no ?? ""}
            placeholder="Ex : 1" className="rounded border p-3 font-normal" />
          </label>
        </div>
      ) : (
        <label className="grid gap-1 text-sm font-semibold">
          Durée en minutes
          <input
            name="duree"
            type="number"
            min={5}
            max={720}
            required
            value={duree}
            onChange={(e) => setDuree(e.target.value)}
            className="rounded border p-3 font-normal"
          />
        </label>
      )}
      {genre === "quiz" ? <div className="grid gap-3 sm:col-span-2">
        <label className="flex gap-2"><input name="chrono_actif" type="checkbox" checked={chrono} onChange={(e)=>setChrono(e.target.checked)} /> Quiz chronométré, note sur 10</label>
        {chrono ? <>
          <label className="grid gap-1">Durée en minutes
            <input name="chrono_minutes" type="number" min={1} max={120} required defaultValue={quiz?.chrono ? quiz.chrono/60 : 10} className="rounded border p-2" />
          </label>
          <label className="grid gap-1">Ouverture (facultatif, heure d’Abidjan)
            <input name="quiz_ouvre" type="datetime-local" defaultValue={quiz?.chrono && quiz.ouvre ? new Date(quiz.ouvre).toISOString().slice(0,16) : ""} className="rounded border p-2" />
          </label>
          <label className="grid gap-1">Fermeture (facultatif, heure d’Abidjan)
            <input name="quiz_ferme" type="datetime-local" defaultValue={quiz?.chrono && quiz.ferme ? new Date(quiz.ferme).toISOString().slice(0,16) : ""} className="rounded border p-2" />
          </label>
          <p className="text-sm">Pour une question à réponse courte, écrivez chaque réponse acceptée sur une ligne commençant par <b>~</b>. Les majuscules et espaces ne changent pas le résultat. Ajoutez séparément les variantes avec ou sans accent si vous souhaitez les accepter.</p>
        </> : null}
      </div> : null}
      {genre === "giga" ? (
        <label className="grid gap-1 text-sm font-semibold sm:col-span-2">
          Sujet complet
          <textarea
            name="sujet"
            value={sujet}
            onChange={(e) => setSujet(e.target.value)}
            rows={18}
            required
            maxLength={20000}
            placeholder={"Exercice 1 (5 points)\n…\n\nExercice 2 (7 points)\n…"}
            className="rounded border p-3 font-normal"
          />
          <span className="font-normal text-slate-600">
            L’élève voit ce sujet à l’ouverture, compose sur feuille et dépose sa copie sur WhatsApp. Une formule s’écrit entre
            deux signes $.
          </span>
        </label>
      ) : (
      <>
      <div className="min-w-0 rounded-lg bg-slate-50 p-3 text-sm text-slate-700 sm:col-span-2">
        <p className="font-semibold">Comment écrire les questions</p>
        <p className="mt-1">
          Laissez une ligne vide entre deux questions. Mettez <b>*</b> devant la bonne réponse, <b>-</b> devant les
          autres, <b>&gt;</b> devant l’explication et <b>#</b> devant la notion à revoir. Une formule s’écrit entre deux
          signes $. Les réponses sont mélangées automatiquement.
        </p>
        {genre !== "quiz" ? (
          <p className="mt-1">
            Pour un vrai sujet, ouvrez chaque exercice avec <b>=</b>, puis écrivez l’énoncé commun. Mettez <b>+</b> devant
            les points d’une question (1 point sans indication). {genre === "examen" ? "Il faut au moins 10 questions pour déverrouiller l’examen." : "Le devoir est corrigé automatiquement selon ce barème."}
          </p>
        ) : null}
        <pre className="mt-2 overflow-x-auto whitespace-pre-wrap rounded border bg-white p-3">{genre === "quiz" ? MODELE : MODELE_EXAMEN}</pre>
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
      </>
      )}
      {lu ? (
        <p aria-live="polite" className={`text-sm sm:col-span-2 ${lu.erreurs.length ? "text-red-700" : "text-emerald-700"}`}>
          {lu.erreurs[0] ?? `${lu.questions.length} question${s} prête${s}${genre === "quiz" ? "" : `, ${points.toLocaleString("fr-FR")} points au total`}.`}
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
        {enCours ? "Enregistrement…" : quiz ? "Enregistrer les modifications" : "Enregistrer (verrouillé)"}
      </button>
    </form>
  );
}
