"use client";

import { useState } from "react";
import { initierPaiement } from "../actions";
import { creditPartiel } from "@/lib/special-regles";

const fcfa = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n)} FCFA`;

export default function PaymentChooser({
  planId,
  studentId,
  moyens,
  configure,
  montant,
  solde = 0,
}: {
  planId: number;
  studentId: string;
  moyens: string[];
  configure: boolean;
  montant: number;
  solde?: number;
}) {
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState("");
  const credit = creditPartiel(solde, montant);
  const [utiliserSolde, setUtiliserSolde] = useState(false);
  const aPayer = montant - (utiliserSolde ? credit : 0);

  async function payer() {
    setErreur("");
    setChargement(true);
    try {
      const result = await initierPaiement({ planId, studentId, montantAffiche: montant, utiliserSolde: utiliserSolde && credit > 0 });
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
        Tu choisiras ton opérateur sur la page de paiement sécurisée. Vérifie le montant affiché avant de confirmer.
      </p>

      {credit > 0 ? (
        <label className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
          <input type="checkbox" className="mt-1" checked={utiliserSolde} onChange={(e) => setUtiliserSolde(e.target.checked)} />
          <span>Utiliser {fcfa(credit)} de mes récompenses. Il restera {fcfa(montant - credit)} à payer. Si le paiement n’aboutit pas, le solde est rendu.</span>
        </label>
      ) : null}

      <button
        type="button"
        onClick={() => void payer()}
        disabled={chargement}
        aria-busy={chargement}
        className="btn btn-primaire min-h-14 w-full text-base disabled:cursor-wait disabled:opacity-70"
      >
        {chargement ? "Ouverture de la page de paiement…" : `Payer ${fcfa(aPayer)}`}
      </button>

      {erreur ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
