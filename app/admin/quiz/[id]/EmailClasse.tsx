"use client";

import { useState } from "react";
import { lotsAdresses } from "@/lib/examens";

/** Ouvre la messagerie de l'administrateur : le site n'envoie rien lui-même. */
export default function EmailClasse({ adresses, sujet, message }: { adresses: string[]; sujet: string; message: string }) {
  const [etat, setEtat] = useState("");
  // Windows coupe un lien « mailto: » au-delà d'environ 2 000 caractères.
  const corps = encodeURIComponent(message.replace(/\n/g, "\r\n"));
  const long = corps.length > 1100;
  const lots = lotsAdresses(adresses, 1700 - (long ? 0 : corps.length));
  async function copier(texte: string, quoi: string) {
    try {
      await navigator.clipboard.writeText(texte);
      setEtat(`${quoi} : copié.`);
    } catch {
      setEtat("La copie n’a pas marché sur ce navigateur.");
    }
  }
  const bouton = "rounded bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700";
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {lots.map((lot, i) => (
          <a
            key={i}
            href={`mailto:?bcc=${lot.map(encodeURIComponent).join(",")}&subject=${encodeURIComponent(sujet)}&body=${long ? "" : corps}`}
            className="rounded bg-emerald-600 px-3 py-2 text-sm font-semibold text-white"
          >
            {lots.length > 1 ? `Préparer l’email ${i + 1} sur ${lots.length}` : "Préparer l’email"}
          </a>
        ))}
        {adresses.length ? (
          <button type="button" className={bouton} onClick={() => copier(adresses.join(", "), "Adresses")}>Copier les adresses</button>
        ) : null}
        <button type="button" className={bouton} onClick={() => copier(message, "Message")}>Copier le message</button>
      </div>
      {long && adresses.length ? (
        <p className="mt-2 text-sm text-slate-600">Le communiqué est long : copiez le message, puis collez-le dans l’email.</p>
      ) : null}
      <p role="status" className="mt-2 text-sm text-slate-600">{etat}</p>
    </div>
  );
}
