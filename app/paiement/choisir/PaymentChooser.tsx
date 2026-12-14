"use client";

import { useState } from "react";
import {
  initierPaiementSoftPay,
  type DemandePaiementSoftPay,
} from "../actions";
import type { MoyenPaiementSasPay } from "@/lib/saspay";

export default function PaymentChooser({
  planId,
  studentId,
  moyens,
  configure,
  premierNom,
}: {
  planId: number;
  studentId: string;
  moyens: MoyenPaiementSasPay[];
  configure: boolean;
  premierNom: string;
}) {
  const [phone, setPhone] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [otp, setOtp] = useState("");
  const [selection, setSelection] = useState<MoyenPaiementSasPay | null>(null);
  const [chargement, setChargement] = useState<string | null>(null);
  const [erreur, setErreur] = useState("");

  async function lancer(moyen: MoyenPaiementSasPay) {
    setSelection(moyen);
    setErreur("");
    if (moyen.otpRequired && !/^\d{4,8}$/.test(otp.trim())) {
      setErreur(moyen.otpInstructions || "Saisis le code de prépaiement demandé par cet opérateur, puis réessaie.");
      document.getElementById("paiement-otp")?.focus();
      return;
    }
    setChargement(moyen.code);
    try {
      const demande: DemandePaiementSoftPay = {
        planId,
        studentId,
        network: moyen.code,
        phone,
        firstName,
        lastName,
        ...(moyen.otpRequired ? { otp } : {}),
      };
      const result = await initierPaiementSoftPay(demande);
      if (!result.ok) {
        setErreur(result.error);
        return;
      }
      window.location.assign(result.url);
    } catch {
      setErreur("Le paiement n’a pas pu démarrer. Réessaie dans quelques instants.");
    } finally {
      setChargement(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {!configure ? (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          Le paiement est momentanément indisponible. Réessaie plus tard.
        </p>
      ) : null}

      <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
        Des frais de réseau peuvent s’ajouter au prix de l’offre. Vérifie le montant total affiché avant de confirmer le paiement.
      </p>

      <label className="text-sm font-semibold text-slate-800" htmlFor="paiement-telephone">
        Numéro Mobile Money
        <input
          id="paiement-telephone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="07 00 00 00 00"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-3 font-normal outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
          aria-describedby="paiement-telephone-aide"
        />
        <span id="paiement-telephone-aide" className="mt-1 block text-xs font-normal text-slate-700">
          Numéro ivoirien à 10 chiffres ; il sera transmis de façon sécurisée à SasPay.
        </span>
      </label>

      <div>
        <h2 className="mb-2 text-base font-bold text-slate-900">Choisis ton moyen de paiement</h2>
        {moyens.length > 0 ? (
          <ul aria-label="Moyens de paiement disponibles" className="flex flex-col gap-2">
            {moyens.map((moyen) => {
              const actif = chargement === moyen.code;
              return (
                <li key={moyen.code}>
                  <button
                    type="button"
                    disabled={!configure || chargement !== null}
                    aria-busy={actif}
                    onClick={() => void lancer(moyen)}
                    className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-slate-300 bg-white px-4 py-3 text-left font-bold text-slate-900 shadow-sm transition hover:border-emerald-700 hover:bg-emerald-50 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span>{moyen.nom}</span>
                    <span className="text-sm font-semibold text-emerald-800">
                      {actif ? "Connexion…" : selection?.code === moyen.code && erreur ? "Réessayer" : "Continuer"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p role="status" className="rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-700">
            Aucun moyen de paiement n’est disponible pour le moment. Réessaie plus tard.
          </p>
        )}
      </div>

      {selection?.otpRequired ? (
        <label className="text-sm font-semibold text-slate-800" htmlFor="paiement-otp">
          Code de prépaiement
          <input
            id="paiement-otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            value={otp}
            onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 8))}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-3 font-normal outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
          />
          <span className="mt-1 block text-xs font-normal text-slate-700">
            {selection.otpInstructions || `Le réseau ${selection.nom} demande ce code avant le paiement.`}
          </span>
          <button
            type="button"
            disabled={chargement !== null}
            onClick={() => void lancer(selection)}
            className="mt-2 min-h-12 w-full rounded-xl bg-emerald-700 px-4 py-3 font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {chargement === selection.code ? "Connexion…" : `Continuer avec ${selection.nom}`}
          </button>
        </label>
      ) : null}

      {erreur ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          <p>{erreur}</p>
          {selection && !selection.otpRequired ? (
            <button
              type="button"
              disabled={chargement !== null}
              onClick={() => void lancer(selection)}
              className="mt-2 min-h-12 rounded-lg border border-red-300 bg-white px-4 py-2 font-bold text-red-900 hover:bg-red-100 disabled:opacity-60"
            >
              Réessayer avec {selection.nom}
            </button>
          ) : null}
        </div>
      ) : null}

      <details className="rounded-lg border border-slate-200 bg-white p-3">
        <summary className="cursor-pointer font-semibold text-slate-800">Nom du payeur (facultatif)</summary>
        <p className="my-2 text-xs text-slate-700">Laisse ces champs vides si tu paies avec les informations du compte{premierNom ? ` de ${premierNom}` : ""}.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-800">
            Prénom
            <input value={firstName} onChange={(event) => setFirstName(event.target.value)} autoComplete="given-name" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-3" />
          </label>
          <label className="text-sm font-medium text-slate-800">
            Nom
            <input value={lastName} onChange={(event) => setLastName(event.target.value)} autoComplete="family-name" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-3" />
          </label>
        </div>
      </details>
    </div>
  );
}
