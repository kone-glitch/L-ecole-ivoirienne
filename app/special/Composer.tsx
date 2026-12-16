"use client";

import { useEffect, useRef, useState } from "react";
import { creditPartiel, type Demande, type Devis, type LigneCatalogue } from "@/lib/special-regles";
import { MAX_MATIERES_SPECIAL } from "@/lib/special-total";
import { calculerDevis, commanderSpecial } from "./actions";

const fcfa = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n)} FCFA`;
const cleSelection = (c: Record<number, number>) => Object.entries(c).sort(([a], [b]) => Number(a) - Number(b))
  .map(([m, f]) => `${m}:${f}`).join("|");

export default function Composer({ parcours, concoursId, catalogue, solde, paiementOuvert, initiales = [], formule }: {
  /** Matières et formule déjà choisies à l'inscription. */
  initiales?: number[];
  formule?: number;
  parcours: Demande["parcours"];
  concoursId: number | null;
  catalogue: LigneCatalogue[];
  solde: number;
  paiementOuvert: boolean;
}) {
  const matieres = [...new Map(catalogue.map((l) => [l.subject_id, l.matiere]))].sort((a, b) => a[1].localeCompare(b[1], "fr"));
  const [recherche, setRecherche] = useState("");
  const [choix, setChoix] = useState<Record<number, number>>({});
  const [devis, setDevis] = useState<Devis | null>(null);
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [chiffrage, setChiffrage] = useState(false);
  const [avecSolde, setAvecSolde] = useState(false);
  const dernier = useRef(0);
  const selectionChiffree = useRef<string | null>(null);
  const demande = (c: Record<number, number>): Demande => ({
    parcours, concoursId, lignes: Object.entries(c).map(([matiere, formule]) => ({ matiere: Number(matiere), formule })),
  });

  async function changer(matiere: number, formule: number | null) {
    if (formule !== null && choix[matiere] === undefined && Object.keys(choix).length >= MAX_MATIERES_SPECIAL) return;
    const suivant = { ...choix };
    if (formule === null) delete suivant[matiere];
    else suivant[matiere] = formule;
    await chiffrer(suivant);
  }

  async function chiffrer(suivant: Record<number, number>) {
    setChoix(suivant);
    setDevis(null);
    setErreur("");
    selectionChiffree.current = null;
    // Seule la dernière sélection compte, même si une réponse plus ancienne arrive après.
    const numero = ++dernier.current;
    if (Object.keys(suivant).length === 0) { setChiffrage(false); return; }
    setChiffrage(true);
    const r = await calculerDevis(demande(suivant)).catch(() => ({ ok: false as const, error: "Vérifie ta connexion et réessaie." }));
    if (numero !== dernier.current) return;
    setChiffrage(false);
    if (r.ok) { selectionChiffree.current = cleSelection(suivant); setDevis(r.devis); }
    else setErreur(r.error);
  }

  useEffect(() => {
    const depart: Record<number, number> = {};
    for (const m of [...new Set(initiales)].slice(0, MAX_MATIERES_SPECIAL)) {
      const lignes = catalogue.filter((l) => l.subject_id === m);
      const choisie = formule === undefined ? [...lignes].sort((a, b) => a.duree_jours - b.duree_jours || a.formule_id - b.formule_id)[0]
        : lignes.find((l) => l.formule_id === formule);
      if (choisie) depart[m] = choisie.formule_id;
    }
    if (Object.keys(depart).length) void chiffrer(depart);
    // Une seule fois, à l'ouverture : ensuite l'élève change librement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const simple = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const total = devis?.total_xof ?? 0;
  const credit = solde >= total ? total : creditPartiel(solde, total);
  const reste = total - (avecSolde ? credit : 0);

  async function payer() {
    if (!devis || chiffrage || selectionChiffree.current !== cleSelection(choix) || occupe) return;
    setOccupe(true);
    setErreur("");
    const r = await commanderSpecial(demande(choix), total, avecSolde && credit > 0).catch(() => ({ ok: false as const, error: "Vérifie ta connexion et réessaie." }));
    if (r.ok) return window.location.assign(r.url);
    await chiffrer(choix);
    setErreur(r.error);
    setOccupe(false);
  }

  return (
    <div className="grid gap-4">
      <fieldset className="grid gap-3" disabled={occupe}>
        <legend className="mb-2 text-sm font-bold">Choisis tes matières et leur formule</legend>
        <input type="search" className="concours-champ" value={recherche} onChange={(e) => setRecherche(e.target.value)}
          aria-label="Chercher une matière" placeholder="Écris une matière, par exemple allemand" />
        <p className="concours-aide">{Object.keys(choix).length} matière(s) choisie(s) sur {MAX_MATIERES_SPECIAL} maximum.</p>
        {initiales.length > MAX_MATIERES_SPECIAL ? <p role="status" className="concours-aide">Seules les {MAX_MATIERES_SPECIAL} premières matières ont été reprises.</p> : null}
        {formule !== undefined && initiales.some((m) => !catalogue.some((l) => l.subject_id === m && l.formule_id === formule)) ?
          <p role="status" className="concours-aide">La formule choisie à l’inscription n’est plus disponible pour certaines matières. Choisis une formule pour elles.</p> : null}
        {!matieres.some(([id, nom]) => choix[id] || simple(nom).includes(simple(recherche))) ? <p>Aucune matière ne correspond.</p> : null}
        {matieres.filter(([id, nom]) => choix[id] || simple(nom).includes(simple(recherche))).map(([id, nom]) => {
          const formules = catalogue.filter((l) => l.subject_id === id).sort((a, b) => a.duree_jours - b.duree_jours || a.formule_id - b.formule_id);
          const choisie = formules.find((l) => l.formule_id === choix[id]);
          return (
            <div key={id} className="concours-carte">
              <label className="flex items-center gap-3 font-bold">
                <input type="checkbox" checked={Boolean(choisie)} disabled={!choisie && Object.keys(choix).length >= MAX_MATIERES_SPECIAL}
                  onChange={(e) => void changer(id, e.target.checked ? formules[0].formule_id : null)} /> {nom}
              </label>
              <p className="concours-aide">{formules.map((l) => `${l.formule} · ${fcfa(l.prix_xof)}`).join(" / ")}</p>
              {choisie && (
                <>
                  <label className="text-sm font-bold">Formule
                    <select className="concours-champ" value={choisie.formule_id} onChange={(e) => void changer(id, Number(e.target.value))}>
                      {formules.map((l) => <option key={l.formule_id} value={l.formule_id}>{l.formule} : {l.duree_jours} jours, {l.seances} séances, {fcfa(l.prix_xof)}</option>)}
                    </select>
                  </label>
                  <p className="concours-aide">{choisie.seances} séances de {choisie.minutes} minutes.{choisie.avantages ? ` ${choisie.avantages}` : ""}</p>
                </>
              )}
            </div>
          );
        })}
      </fieldset>
      <div aria-live="polite" className="grid gap-4">
        {chiffrage && <p role="status" className="concours-aide">Calcul du total…</p>}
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
