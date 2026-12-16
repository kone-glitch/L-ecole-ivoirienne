"use client";

import { useEffect, useRef, useState } from "react";
import { creditPartiel, nomDuree, type Demande, type Devis, type Ligne, type LigneCatalogue } from "@/lib/special-regles";
import { MAX_MATIERES_GRATUITES, MAX_MATIERES_SPECIAL, dureesProposees, niveauDepart, questionsNiveaux, tarifMatiere } from "@/lib/special-total";
import { calculerDevis, commanderSpecial } from "./actions";
import ChoixNiveau, { AideNiveaux, type NiveauChoisi } from "./ChoixNiveau";

/** Matière suivie avec le compte gratuit : rien à payer, donc absente de la commande. */
const GRATUIT = 0;

const fcfa = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n)} FCFA`;
const cleSelection = (c: Record<number, number>) => Object.entries(c).sort(([a], [b]) => Number(a) - Number(b))
  .map(([m, f]) => `${m}:${f}`).join("|");

export default function Composer({ parcours, concoursId, catalogue, solde, paiementOuvert, initiales = [], demandes = [] }: {
  /** Matières cochées à l'inscription, et niveau choisi pour chacune. */
  initiales?: number[];
  demandes?: Ligne[];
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
  const payantes = (c: Record<number, number>) => Object.entries(c).filter(([, f]) => f !== GRATUIT).map(([matiere, formule]) => ({ matiere: Number(matiere), formule }));
  const demande = (c: Record<number, number>): Demande => ({ parcours, concoursId, lignes: payantes(c) });

  async function changer(matiere: number, formule: number | null) {
    if (formule !== null && choix[matiere] === undefined && Object.keys(choix).length >= MAX_MATIERES_SPECIAL) return;
    const suivant = { ...choix };
    if (formule === null) delete suivant[matiere];
    else suivant[matiere] = formule;
    if (Object.values(suivant).filter((f) => f === GRATUIT).length > MAX_MATIERES_GRATUITES) return;
    await chiffrer(suivant);
  }

  async function chiffrer(suivant: Record<number, number>) {
    setChoix(suivant);
    setDevis(null);
    setErreur("");
    selectionChiffree.current = null;
    // Seule la dernière sélection compte, même si une réponse plus ancienne arrive après.
    const numero = ++dernier.current;
    if (payantes(suivant).length === 0) { setChiffrage(false); return; }
    setChiffrage(true);
    const r = await calculerDevis(demande(suivant)).catch(() => ({ ok: false as const, error: "Vérifie ta connexion et réessaie." }));
    if (numero !== dernier.current) return;
    setChiffrage(false);
    if (r.ok) { selectionChiffree.current = cleSelection(suivant); setDevis(r.devis); }
    else setErreur(r.error);
  }

  useEffect(() => {
    const depart: Record<number, number> = {};
    for (const m of [...new Set([...demandes.map((d) => d.matiere), ...initiales])].slice(0, MAX_MATIERES_SPECIAL)) {
      const lignes = catalogue.filter((l) => l.subject_id === m);
      const voulue = demandes.find((d) => d.matiere === m)?.formule;
      // Niveau non choisi, ou plus en vente : Gratuit. L'élève décide lui-même de payer.
      if (lignes.some((l) => l.formule_id === voulue)) depart[m] = voulue!;
      else if (lignes.length && Object.values(depart).filter((f) => f === GRATUIT).length < MAX_MATIERES_GRATUITES) depart[m] = GRATUIT;
    }
    if (Object.keys(depart).length) void chiffrer(depart);
    // Une seule fois, à l'ouverture : ensuite l'élève change librement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const gratuites = Object.values(choix).filter((f) => f === GRATUIT).length;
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
        <legend className="mb-2 text-sm font-bold">Choisis une matière, puis Gratuit, Standard ou Premium</legend>
        <input type="search" className="concours-champ" value={recherche} onChange={(e) => setRecherche(e.target.value)}
          aria-label="Chercher une matière" placeholder="Écris une matière, par exemple allemand" />
        <p className="concours-aide">{Object.keys(choix).length} matière(s) choisie(s), dont {gratuites} gratuite(s) sur {MAX_MATIERES_GRATUITES} maximum.</p>
        {initiales.length > MAX_MATIERES_SPECIAL ? <p role="status" className="concours-aide">Seules les {MAX_MATIERES_SPECIAL} premières matières ont été reprises.</p> : null}
        {demandes.some((d) => d.formule !== GRATUIT && !catalogue.some((l) => l.subject_id === d.matiere && l.formule_id === d.formule)) ?
          <p role="status" className="concours-aide">Un choix fait à l’inscription n’est plus disponible. Vérifie le niveau de chaque matière.</p> : null}
        {!matieres.some(([id, nom]) => choix[id] !== undefined || simple(nom).includes(simple(recherche))) ? <p>Aucune matière ne correspond.</p> : null}
        {matieres.filter(([id, nom]) => choix[id] !== undefined || simple(nom).includes(simple(recherche))).map(([id, nom]) => {
          const formules = catalogue.filter((l) => l.subject_id === id).sort((a, b) => a.duree_jours - b.duree_jours || a.formule_id - b.formule_id);
          const prises = choix[id] !== undefined;
          const choisie = formules.find((l) => l.formule_id === choix[id]);
          const durees = dureesProposees(formules);
          const duree = choisie?.duree_jours ?? durees[0];
          const prix = { standard: tarifMatiere(formules, id, "standard", duree)?.prix_xof, premium: tarifMatiere(formules, id, "premium", duree)?.prix_xof };
          const depart = niveauDepart(gratuites, prix);
          const de = (n: NiveauChoisi, d: number) => (n === "gratuit" ? GRATUIT : tarifMatiere(formules, id, n, d)?.formule_id);
          return (
            <div key={id} className="concours-carte">
              <label className="flex items-center gap-3 font-bold">
                <input type="checkbox" checked={prises} disabled={!prises && (depart === null || Object.keys(choix).length >= MAX_MATIERES_SPECIAL)}
                  onChange={(e) => void changer(id, e.target.checked ? de(depart ?? "gratuit", duree) ?? GRATUIT : null)} /> {nom}
              </label>
              {prises ? (
                <ChoixNiveau groupe={`niveau-${parcours}-${concoursId ?? 0}-${id}`} matiere={nom} valeur={choisie?.niveau ?? "gratuit"}
                  prix={prix} gratuitFerme={choix[id] !== GRATUIT && gratuites >= MAX_MATIERES_GRATUITES}
                  onChange={(n) => void changer(id, de(n, duree) ?? GRATUIT)} />
              ) : <p className="concours-aide">Coche la matière pour voir les trois choix.</p>}
              {choisie ? (
                <>
                  <label className="text-sm font-bold">Durée
                    <select className="concours-champ" value={choisie.formule_id} onChange={(e) => void changer(id, Number(e.target.value))}>
                      {formules.filter((l) => l.niveau === choisie.niveau).map((l) => <option key={l.formule_id} value={l.formule_id}>{nomDuree(l.duree_jours)} : {fcfa(l.prix_xof)}</option>)}
                    </select>
                  </label>
                  <p className="concours-aide">{choisie.seances} séance{choisie.seances > 1 ? "s" : ""} de {choisie.minutes} minutes.{choisie.avantages ? ` ${choisie.avantages}` : ""}</p>
                </>
              ) : null}
            </div>
          );
        })}
        <AideNiveaux questions={questionsNiveaux(catalogue)} />
      </fieldset>
      <div aria-live="polite" className="grid gap-4">
        {Object.keys(choix).length > 0 && payantes(choix).length === 0 ? <p role="status">Rien à payer : ces matières restent avec ton compte gratuit.</p> : null}
        {chiffrage && <p role="status" className="concours-aide">Calcul du total…</p>}
        {erreur && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-700">{erreur}</p>}
        {devis && (
          <section className="concours-carte">
            <h3 className="font-bold">Récapitulatif</h3>
            <ul className="grid gap-1 text-sm">
              {devis.lignes.map((l) => <li key={l.matiere} className="flex justify-between gap-3"><span>{l.nom} · {l.formule}</span><strong className="whitespace-nowrap">{fcfa(l.prix_xof)}</strong></li>)}
              {devis.reduction && <li className="flex justify-between gap-3"><span>{devis.reduction}</span><strong>−{Number(devis.reduction_pct)} %</strong></li>}
            </ul>
            <p className="flex justify-between gap-3 text-lg"><span>Total</span><strong>{fcfa(total)}</strong></p>
            {credit > 0 && (
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" className="mt-1" checked={avecSolde} onChange={(e) => setAvecSolde(e.target.checked)} />
                <span>Utiliser {fcfa(credit)} de mes récompenses.</span>
              </label>
            )}
            <p className="concours-aide">Ton tuteur spécialisé est attribué automatiquement. Si une matière est déjà active, la nouvelle durée s’ajoute à la suite. Si tu passes de Standard à Premium, Premium commence tout de suite et tes jours Standard restants reprennent après.</p>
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
