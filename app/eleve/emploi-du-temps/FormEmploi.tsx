"use client";

import { useState } from "react";
import {
  composer,
  finDuCours,
  HEURE_MAX,
  HEURE_MIN,
  heureLisible,
  JOURS,
  joursMinimum,
  type MatiereSuivie,
} from "@/lib/emploi-du-temps";
import BoutonCorriger from "../quiz/BoutonCorriger";
import { creerEmploi } from "./actions";

export default function FormEmploi({
  matieres,
  jours: joursActuels = [],
  heure: heureActuelle = "18:00",
  texte,
}: {
  matieres: MatiereSuivie[];
  jours?: number[];
  heure?: string;
  texte: string;
}) {
  const [jours, setJours] = useState(joursActuels);
  const [heure, setHeure] = useState(heureActuelle);
  const minimum = joursMinimum(matieres.length);
  const manque = minimum - jours.length;
  const creneaux = manque > 0 ? null : composer(matieres, jours, heure);
  const fin = creneaux?.map((c) => finDuCours(c.heure)).sort().at(-1);

  return (
    <form action={creerEmploi} className="emploi-form">
      <fieldset>
        <legend>Tes jours de cours ({minimum} au minimum)</legend>
        <div className="emploi-jours">
          {JOURS.map((nom, i) => (
            <label key={nom}>
              <input
                type="checkbox"
                name="jour"
                value={i + 1}
                checked={jours.includes(i + 1)}
                onChange={(e) => setJours(e.target.checked ? [...jours, i + 1] : jours.filter((j) => j !== i + 1))}
              />
              <span>{nom}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="emploi-heure">
        <span>Heure du premier cours</span>
        <input
          type="time"
          name="heure"
          required
          min={HEURE_MIN}
          max={HEURE_MAX}
          value={heure}
          onChange={(e) => setHeure(e.target.value)}
        />
      </label>
      <p role="status" className="emploi-aide">
        {manque > 0
          ? `Choisis encore ${manque} jour${manque > 1 ? "s" : ""}.`
          : creneaux && fin
            ? `${creneaux.length} cours par semaine. Tu finiras au plus tard à ${heureLisible(fin)}.`
            : `Choisis une heure entre ${heureLisible(HEURE_MIN)} et ${heureLisible(HEURE_MAX)}.`}
      </p>
      <p className="emploi-avis">
        Ton emploi du temps est strict : chaque cours s’ouvre à son heure et se commence le jour même. Tu ne peux le
        changer qu’une fois par semaine.
      </p>
      <BoutonCorriger texte={texte} attente="Enregistrement…" />
    </form>
  );
}
