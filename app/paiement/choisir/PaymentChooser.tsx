"use client";

import { useState } from "react";
import { initierPaiement } from "../actions";

export default function PaymentChooser({
  planId,
  studentId,
  moyens,
  configure,
  montant,
}: {
  planId: number;
  studentId: string;
  moyens: string[];
  configure: boolean;
  montant: string;
}) {
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState("");

  async function payer() {
    setErreur("");
    setChargement(true);
    try {
      const result = await initierPaiement({ planId, studentId });
      if (!result.ok) {
        setErreur(result.error);
        setChargement(false);
        return;
      }
      // On garde l'état « chargement » pendant la redirection vers la page de règlement.
      window.location.assign(result.url);
    } catch {
      setErreur("Le paiement n’a pas pu démarrer. Vérifie ta connexion et réessaie.");
      setChargement(false);
    }
  }

  if (!configure) {
    return (
      <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
        Le paiement est momentanément indisponible. Réessaie plus tard.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {moyens.length > 0 ? (
        <div>
          <h2 className="mb-2 text-sm font-bold text-slate-800">Moyens acceptés</h2>
          <ul aria-label="Moyens de paiement disponibles" className="flex flex-wrap gap-2">
            {moyens.map((nom) => (
              <li key={nom} className="puce puce-gris">{nom}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
        Tu choisiras ton opérateur sur la page de paiement sécurisée. Des frais de réseau peuvent s’ajouter : vérifie le montant total avant de confirmer.
      </p>

      <button
        type="button"
        onClick={() => void payer()}
        disabled={chargement}
        aria-busy={chargement}
        className="btn btn-primaire min-h-14 w-full text-base disabled:cursor-wait disabled:opacity-70"
      >
        {chargement ? "Ouverture de la page de paiement…" : `Payer ${montant}`}
      </button>

      {erreur ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
