"use client";

import { useState } from "react";
import { MAX_MATIERES_SPECIAL, formulesClasse, formuleDisponible, prixMatiere, totalSpecial, type Reduction, type TarifClasse } from "@/lib/special-total";
import { GROUPES_CLASSES, groupeClasse, groupesMatieres } from "@/lib/lecons";

type Choix = { id: number; name: string };
export type ClasseProposee = Choix & { matieres: number[]; tarifs: TarifClasse[] };

const CHAMP = "mt-1 w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3 font-normal";
const LISTE = "mt-2 grid max-h-60 gap-1 overflow-y-auto rounded-xl border border-slate-300 bg-white/80 p-2";
const LIGNE = "flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 font-normal hover:bg-emerald-50 has-[:checked]:bg-emerald-50 has-[:checked]:font-bold";
const simple = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const fcfa = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n)} FCFA`;

/** Général : toutes les matières de la classe. Spécial : matières cochées une par une, avec le total. */
export default function ChoixParcours({
  classes,
  matieres,
  reductions,
  general,
  venteOuverte,
}: {
  classes: ClasseProposee[];
  matieres: Choix[];
  reductions: Reduction[];
  /** Forfait général déjà choisi : pas de parcours spécial. */
  general: boolean;
  venteOuverte: boolean;
}) {
  const [special, setSpecial] = useState(false);
  const [filtreClasse, setFiltreClasse] = useState("");
  const [classe, setClasse] = useState<ClasseProposee | null>(null);
  const [filtre, setFiltre] = useState("");
  const [cochees, setCochees] = useState<number[]>([]);
  const [formuleChoisie, setFormule] = useState<number | null>(null);

  const visibles = classes.filter((c) => simple(c.name).includes(simple(filtreClasse)));
  const proposees = classe ? matieres.filter((m) => classe.matieres.includes(m.id)) : [];
  const trouvees = proposees.filter((m) => simple(m.name).includes(simple(filtre)));
  const choisies = proposees.filter((m) => cochees.includes(m.id));
  const tarifs = classe?.tarifs ?? [];
  const formules = formulesClasse(tarifs);
  const compatibles = formules.filter((f) => formuleDisponible(tarifs, f.formule_id, choisies.map((m) => m.id)));
  const formule = formuleChoisie === null ? compatibles[0] : compatibles.find((f) => f.formule_id === formuleChoisie);
  const prix = choisies.map((m) => prixMatiere(tarifs, m.id, formule?.formule_id));
  const complet = prix.length > 0 && prix.every((p) => p !== undefined);
  const { total, reduction } = totalSpecial(prix.filter((p) => p !== undefined), reductions);

  return (
    <>
      <input type="hidden" name="parcours" value={special ? "special" : "general"} />
      {general ? null : (
        <fieldset>
          <legend className="text-sm font-bold">Ton inscription</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {[
              { valeur: false, titre: "Général", aide: "Toutes les matières de ta classe" },
              { valeur: true, titre: "Spécial", aide: "Seulement les matières que tu coches" },
            ].map((o) => (
              <label key={o.titre} className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-300 bg-white/80 p-3 text-sm has-[:checked]:border-emerald-700 has-[:checked]:bg-emerald-50">
                <input type="radio" name="choix-parcours" checked={special === o.valeur} onChange={() => setSpecial(o.valeur)} className="mt-1" />
                <span><strong className="block text-base">{o.titre}</strong>{o.aide}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <fieldset className="text-sm">
        <legend className="font-bold">Ta classe ou ta série</legend>
        <input type="search" value={filtreClasse} onChange={(e) => setFiltreClasse(e.target.value)} aria-label="Chercher ta classe ou ta série"
          placeholder="Écris ta classe, par exemple Terminale D" className={CHAMP} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
        <div className={LISTE}>
          {/* La classe choisie reste affichée, même si la recherche change : elle doit partir avec le formulaire. */}
          {GROUPES_CLASSES.map((groupe) => {
            const niveaux = classes.filter((c) => (c.id === classe?.id || visibles.includes(c)) && groupeClasse(c.name) === groupe);
            return niveaux.length ? <div key={groupe}>
              <p className="px-3 pt-2 text-xs font-bold text-slate-600">{groupe}</p>
              {niveaux.map((c) => <label key={c.id} className={LIGNE}>
                <input type="radio" name="level_id" value={c.id} required checked={classe?.id === c.id}
                  onChange={() => { setClasse(c); setCochees([]); setFiltre(""); setFormule(null); }} /> {c.name}
              </label>)}
            </div> : null;
          })}
          {visibles.length ? null : <p className="px-3 py-2">Aucune classe ne correspond.</p>}
        </div>
      </fieldset>

      {special ? (
        <fieldset className="text-sm">
          <legend className="font-bold">Tes matières</legend>
          {!classe ? (
            <p className="mt-2">Choisis d’abord ta classe.</p>
          ) : (
            <>
              <input type="search" value={filtre} onChange={(e) => setFiltre(e.target.value)} aria-label="Chercher une matière"
                placeholder="Écris une matière, par exemple allemand" className={CHAMP} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
              {formules.length > 0 ? (
                <label className="mt-3 block font-bold">Durée pour les matières cochées
                  <select value={formule?.formule_id ?? ""} onChange={(e) => setFormule(Number(e.target.value))} required className={CHAMP}>
                    <option value="" disabled>Choisir une formule compatible</option>
                    {formules.map((f) => <option key={f.formule_id} value={f.formule_id}
                      disabled={!compatibles.some((c) => c.formule_id === f.formule_id)}>{f.formule} · {f.duree_jours} jours</option>)}
                  </select>
                </label>
              ) : null}
              <p className="mt-2 text-slate-600">{choisies.length} matière{choisies.length > 1 ? "s" : ""} cochée{choisies.length > 1 ? "s" : ""} sur {MAX_MATIERES_SPECIAL} maximum.</p>
              <div className={LISTE}>
                {groupesMatieres(proposees.filter((m) => cochees.includes(m.id) || trouvees.includes(m)), (m) => m.name).map(([groupe, liste]) => <div key={groupe}>
                  <p className="px-3 pt-2 text-xs font-bold text-slate-600">{groupe}</p>
                  {liste.map((m) => <label key={m.id} className={LIGNE}>
                    <input type="checkbox" checked={cochees.includes(m.id)} disabled={!cochees.includes(m.id) && cochees.length >= MAX_MATIERES_SPECIAL}
                      onChange={(e) => {
                        const coche = e.target.checked;
                        setCochees((avant) => coche ? [...new Set([...avant, m.id])].slice(0, MAX_MATIERES_SPECIAL) : avant.filter((i) => i !== m.id));
                      }} />
                    <span className="flex-1">{m.name}</span>
                    {prixMatiere(tarifs, m.id, formule?.formule_id) !== undefined ? <span className="text-xs text-emerald-800">{fcfa(prixMatiere(tarifs, m.id, formule?.formule_id)!)}</span> : null}
                  </label>)}
                </div>)}
                {trouvees.length ? null : <p className="px-3 py-2">Aucune matière ne correspond.</p>}
              </div>
              {choisies.map((m) => <input key={m.id} type="hidden" name="matieres" value={m.id} />)}
              {formule ? <input type="hidden" name="formule" value={formule.formule_id} /> : null}
              <div aria-live="polite" className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-950">
                {!venteOuverte ? <p className="mb-2 text-sm">Tarifs indicatifs. La vente des abonnements par matière est encore fermée.</p> : null}
                {choisies.length === 0 ? (
                  <p>Coche au moins une matière.</p>
                ) : (
                  <>
                    <ul>
                      {choisies.map((m, i) => (
                        <li key={m.id} className="flex justify-between gap-3">
                          <span>{m.name}</span>
                          {prix[i] !== undefined ? <strong className="whitespace-nowrap">{fcfa(prix[i])}</strong> : null}
                        </li>
                      ))}
                    </ul>
                    {complet ? (
                      <>
                        {reduction ? <p className="mt-1 flex justify-between gap-3"><span>{reduction.nom}</span><strong>−{Number(reduction.pct)} %</strong></p> : null}
                        <p className="mt-2 flex justify-between gap-3 border-t border-emerald-200 pt-2 text-base font-bold">
                          <span>{venteOuverte ? "Total" : "Total indicatif"} · {choisies.length} matière{choisies.length > 1 ? "s" : ""}</span><span className="whitespace-nowrap">{fcfa(total)}</span>
                        </p>
                      </>
                    ) : (
                      <p className="mt-2">
                        Aucun tarif commun pour cette sélection. Retire une matière ou vérifie les formules disponibles après ton inscription.
                      </p>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </fieldset>
      ) : null}
    </>
  );
}
