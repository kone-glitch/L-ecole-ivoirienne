"use client";

import { useState } from "react";
import { commanderSpecial } from "@/app/special/actions";
import { creditPartiel, type Demande } from "@/lib/special-regles";

const fcfa = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n)} FCFA`;

export default function Payer({ demande, total, solde, ouvert }: { demande: Demande; total: number; solde: number; ouvert: boolean }) {
  const [avecSolde, setAvecSolde] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");
  const credit = solde >= total ? total : creditPartiel(solde, total);
  const reste = total - (avecSolde ? credit : 0);

  async function payer() {
    setOccupe(true);
    setErreur("");
    const r = await commanderSpecial(demande, total, avecSolde && credit > 0).catch(() => ({ ok: false as const, error: "Vérifie ta connexion et réessaie." }));
    // Payé entièrement avec les récompenses : l'adresse rendue est relative à la page des abonnements.
    if (r.ok) return window.location.assign(r.url.startsWith("?") ? `/eleve/special${r.url}` : r.url);
    setErreur(r.error);
    setOccupe(false);
  }

  return (
    <div className="grid gap-3">
      {credit > 0 ? (
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-1" checked={avecSolde} onChange={(e) => setAvecSolde(e.target.checked)} />
          <span>Utiliser {fcfa(credit)} de mes récompenses.</span>
        </label>
      ) : null}
      {erreur ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-700">{erreur}</p> : null}
      {ouvert || reste === 0 ? (
        <button type="button" className="btn btn-primaire" disabled={occupe} aria-busy={occupe} onClick={() => void payer()}>
          {occupe ? "Un instant…" : reste === 0 ? "Activer avec mes récompenses" : `Payer ${fcfa(reste)}`}
        </button>
      ) : <p className="concours-avis">Le paiement est momentanément indisponible.</p>}
    </div>
  );
}
