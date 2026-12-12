"use client";

import { useState } from "react";

export default function QuotaMessagesField({
  quotaInitial,
  name,
  maxEchanges,
}: {
  quotaInitial: number;
  name: string;
  maxEchanges: number;
}) {
  const [quota, setQuota] = useState(String(quotaInitial * 2));
  const valeur = quota === "" ? null : Number(quota);
  const maxMessages = maxEchanges * 2;
  const valide =
    valeur !== null &&
    Number.isInteger(valeur) &&
    valeur >= 0 &&
    valeur <= maxMessages &&
    valeur % 2 === 0;

  return (
    <div className="text-sm">
      <label>
        Messages du tuteur par jour
        <input
          name={name}
          type="number"
          min={0}
          max={maxMessages}
          step={2}
          required
          value={quota}
          onChange={(event) => setQuota(event.target.value)}
          className="mt-1 w-full rounded border p-2"
        />
      </label>
      <p className="mt-1 text-xs leading-relaxed text-slate-600" aria-live="polite">
        {valide
          ? `${valeur} messages ÷ 2 = ${valeur / 2} échanges complets par jour.`
          : `Saisis un nombre pair entre 0 et ${maxMessages} messages.`}
        {" "}Un échange complet comprend la question de l’élève et la réponse du tuteur.
      </p>
    </div>
  );
}
