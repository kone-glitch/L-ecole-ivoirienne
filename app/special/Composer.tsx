"use client";

import { useRef, useState } from "react";
import { creditPartiel, type Demande, type Devis, type LigneCatalogue } from "@/lib/special-regles";
import { calculerDevis, commanderSpecial } from "./actions";

const fcfa = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n)} FCFA`;

export default function Composer({ parcours, concoursId, catalogue, solde, paiementOuvert }: {
  parcours: Demande["parcours"];
  concoursId: number | null;
  catalogue: LigneCatalogue[];
  solde: number;
  paiementOuvert: boolean;
}) {
  const matieres = [...new Map(catalogue.map((l) => [l.subject_id, l.matiere]))];
  const [choix, setChoix] = useState<Record<number, number>>({});
  const [devis, setDevis] = useState<Devis | null>(null);
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [avecSolde, setAvecSolde] = useState(false);
  const dernier = useRef(0);
  const demande = (c: Record<number, number>): Demande => ({
    parcours, concoursId, lignes: Object.entries(c).map(([matiere, formule]) => ({ matiere: Number(matiere), formule })),
  });

  async function changer(matiere: number, formule: number | null) {
    const suivant = { ...choix };
    if (formule === null) delete suivant[matiere];
    else suivant[matiere] = formule;
    setChoix(suivant);
    setDevis(null);
    setErreur("");
    // Seule la dernière sélection compte, même si une réponse plus ancienne arrive après.
    const numero = ++dernier.current;
    if (Object.keys(suivant).length === 0) return;
    const r = await calculerDevis(demande(suivant)).catch(() => ({ ok: false as const, error: "Vérifie ta connexion et réessaie." }));
    if (numero !== dernier.current) return;
    if (r.ok) setDevis(r.devis);
    else setErreur(r.error);
  }

  const total = devis?.total_xof ?? 0;
  const credit = solde >= total ? total : creditPartiel(solde, total);
  const reste = total - (avecSolde ? credit : 0);

  async function payer() {
    setOccupe(true);
    setErreur("");
    const r = await commanderSpecial(demande(choix), total, avecSolde && credit > 0).catch(() => ({ ok: false as const, error: "Vérifie ta connexion et réessaie." }));
    if (r.ok) return window.location.assign(r.url);
    setErreur(r.error);
    setOccupe(false);
  }

  return (
    <div className="grid gap-4">
      <fieldset className="grid gap-3" disabled={occupe}>
        <legend className="mb-2 text-sm font-bold">Choisis tes matières et leur formule</legend>
        {matieres.map(([id, nom]) => {
          const formules = catalogue.filter((l) => l.subject_id === id);
          const choisie = formules.find((l) => l.formule_id === choix[id]);
          return (
            <div key={id} className="concours-carte">
              <label className="flex items-center gap-3 font-bold">
                <input type="checkbox" checked={Boolean(choisie)} onChange={(e) => void changer(id, e.target.checked ? formules[0].formule_id : null)} /> {nom}
              </label>
              {choisie && (
                <>
                  <label className="text-sm font-bold">Formule
                    <select className="concours-champ" value={choisie.formule_id} onChange={(e) => void changer(id, Number(e.target.value))}>
                      {formules.map((l) => <option key={l.formule_id} value={l.formule_id}>{l.formule} : {l.duree_jours} jours, {l.seances} séances, {fcfa(l.prix_xof)}</option>)}
                    </select>
                  </label>
                  <p className="concours-aide">{choisie.seances} séances de {choisie.minutes} minutes et {choisie.questions_jour} questions par jour.{choisie.avantages ? ` ${choisie.avantages}` : ""}</p>
                </>
              )}
            </div>
          );
        })}
      </fieldset>
      <div aria-live="polite" className="grid gap-4">
        {erreur && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-700">{erreur}</p>}
        {devis && (
          <section className="concours-carte">
            <h3 className="font-bold">Récapitulatif</h3>
            <ul className="grid gap-1 text-sm">
              {devis.lignes.map((l) => <li key={l.matiere} className="flex justify-between gap-3"><span>{l.nom} · {l.formule} ({l.duree_jours} jours)</span><strong className="whitespace-nowrap">{fcfa(l.prix_xof)}</strong></li>)}
              {devis.reduction && <li className="flex justify-between gap-3"><span>{devis.reduction}</span><strong>−{Number(devis.reduction_pct)} %</strong></li>}
            </ul>
            <p className="flex justify-between gap-3 text-lg"><span>Total</span><strong>{fcfa(total)}</strong></p>
            {credit > 0 && (
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" className="mt-1" checked={avecSolde} onChange={(e) => setAvecSolde(e.target.checked)} />
                <span>Utiliser {fcfa(credit)} de mes récompenses.</span>
              </label>
            )}
            <p className="concours-aide">Ton tuteur spécialisé est attribué automatiquement. Si une matière est déjà active, la nouvelle durée s’ajoute à la suite.</p>
            {paiementOuvert || reste === 0 ? (
              <button type="button" className="btn btn-primaire" disabled={occupe} aria-busy={occupe} onClick={() => void payer()}>
                {occupe ? "Un instant…" : reste === 0 ? "Activer avec mes récompenses" : `Payer ${fcfa(reste)}`}
              </button>
            ) : <p className="concours-avis">Le paiement est momentanément indisponible.</p>}
          </section>
        )}
      </div>
    </div>
  );
}
