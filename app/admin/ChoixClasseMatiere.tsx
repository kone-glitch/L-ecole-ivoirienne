"use client";

import { useState } from "react";
import { filtrerMatieresClasse } from "@/lib/regles-matieres-classe";

type Choix = { id: number; name: string; code?: string; slug?: string };
export type LienMatiere = { level_id: number; subject_id: number };

/** Classe puis matière : seules les matières de la classe choisie sont proposées. */
export default function ChoixClasseMatiere({
  niveaux, matieres, liens, champs = ["level_id", "subject_id"], vides, niveauRequis = true, matiereRequise = false,
  niveauInitial, matiereInitiale, etiquette, select,
}: {
  niveaux: Choix[]; matieres: Choix[]; liens: LienMatiere[]; champs?: [string, string]; vides: [string, string];
  niveauRequis?: boolean; matiereRequise?: boolean; niveauInitial?: number; matiereInitiale?: number | null;
  etiquette: string; select: string;
}) {
  const [niveau, setNiveau] = useState(String(niveauInitial ?? ""));
  const [matiere, setMatiere] = useState(String(matiereInitiale ?? ""));
  const deLaClasse = (classe: string) => !classe && !niveauRequis
    ? matieres
    : filtrerMatieresClasse(niveaux.find((n) => String(n.id) === classe), matieres, liens);
  const attente = niveauRequis && !niveau;
  return (
    <>
      <label className={etiquette}>
        <span>Classe</span>
        <select
          name={champs[0]}
          required={niveauRequis}
          value={niveau}
          onChange={(e) => {
            setNiveau(e.target.value);
            if (!deLaClasse(e.target.value).some((m) => String(m.id) === matiere)) setMatiere("");
          }}
          className={select}
        >
          <option value="" disabled={niveauRequis}>{vides[0]}</option>
          {niveaux.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
        </select>
      </label>
      <label className={etiquette}>
        <span>Matière</span>
        <select name={champs[1]} required={matiereRequise} disabled={attente} value={matiere} onChange={(e) => setMatiere(e.target.value)} className={select}>
          <option value="" disabled={matiereRequise}>{attente ? "Choisissez d’abord la classe" : vides[1]}</option>
          {attente ? null : deLaClasse(niveau).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </label>
    </>
  );
}
