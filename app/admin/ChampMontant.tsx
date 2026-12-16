"use client";

import { useState } from "react";
import { dollarsSaisis, enFcfa, versFcfa } from "@/lib/dollars";

/** Saisie en dollars, enregistrement en FCFA. Sans changement, le prix d'origine est renvoyé tel quel. */
export default function ChampMontant({ name, xof, taux, libelle, min = 0, pas = 1, requis = false, className = "" }: {
  name: string;
  xof: number | null;
  taux: number | null;
  libelle: string;
  min?: number;
  pas?: number;
  requis?: boolean;
  className?: string;
}) {
  const depart = xof === null ? "" : taux ? dollarsSaisis(xof, taux) : String(xof);
  const [saisie, setSaisie] = useState(depart);
  if (!taux) {
    return (
      <span className="flex items-center gap-2">
        <input name={name} type="number" min={min} step={pas} required={requis} defaultValue={xof ?? ""} aria-label={`${libelle}, en FCFA`} className={className} />
        <span className="text-sm text-slate-600">FCFA</span>
      </span>
    );
  }
  const valeur = saisie === depart ? xof : versFcfa(saisie, taux, pas);
  const tropBas = valeur !== null && valeur < min;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <input type="hidden" name={name} value={valeur ?? ""} />
      <input
        type="text" inputMode="decimal" pattern="[0-9 ]*([.,][0-9]*)?" required={requis} value={saisie}
        onChange={(e) => { setSaisie(e.target.value); }}
        aria-label={`${libelle}, en dollars`} className={className}
      />
      <span className="text-sm text-slate-600">
        $ {valeur === null ? "" : <>= <strong className={tropBas ? "text-red-700" : ""}>{enFcfa(valeur)}</strong>{tropBas ? ` (minimum ${enFcfa(min)})` : ""}</>}
      </span>
    </span>
  );
}
