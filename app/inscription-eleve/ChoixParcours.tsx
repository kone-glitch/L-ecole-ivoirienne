"use client";

import { useMemo, useState } from "react";
import { MAX_MATIERES_SPECIAL, dureesProposees, questionsNiveaux, tarifMatiere, tarifsCommuns, totalSpecial, type Reduction, type TarifClasse } from "@/lib/special-total";
import { NOMS_NIVEAUX, nomDuree } from "@/lib/special-regles";
import ChoixNiveau, { AideNiveaux, type NiveauChoisi } from "@/app/special/ChoixNiveau";
import { GROUPES_CLASSES, groupeClasse, groupesMatieres } from "@/lib/lecons";

type Choix = { id: number; name: string };
export type ClasseProposee = Choix & { matieres: number[]; tarifs: TarifClasse[] };

const CHAMP = "mt-1 w-full rounded-xl border border-slate-300 bg-white/80 px-4 py-3 font-normal";
const CADRE = "mt-2 grid gap-1 rounded-xl border border-slate-300 bg-white/80 p-2";
const LISTE = `${CADRE} max-h-72 overflow-y-auto`;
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
  const [niveaux, setNiveaux] = useState<Record<number, NiveauChoisi>>({});
  const [dureeChoisie, setDuree] = useState<number | null>(null);
  const [retirees, setRetirees] = useState<string[]>([]);
  const communs = useMemo(() => tarifsCommuns(classes), [classes]);

  const visibles = classes.filter((c) => simple(c.name).includes(simple(filtreClasse)));
  // Sans classe choisie : toutes les matières du site. Ensuite, seulement celles de la classe.
  const proposees = matieres.filter((m) => (classe ? [classe] : classes).some((c) => c.matieres.includes(m.id)));
  const trouvees = proposees.filter((m) => simple(m.name).includes(simple(filtre)));
  const choisies = proposees.filter((m) => cochees.includes(m.id));
  const tarifs = classe?.tarifs ?? communs;
  const durees = dureesProposees(tarifs);
  const duree = durees.find((d) => d === dureeChoisie) ?? durees[0];
  const niveauDe = (id: number) => niveaux[id] ?? "gratuit";
  // Gratuit : 0 FCFA. Niveau sans prix dans cette classe : undefined, donc pas de total.
  const lignes = choisies.map((m) => {
    const niveau = niveauDe(m.id);
    const tarif = niveau === "gratuit" ? undefined : tarifMatiere(tarifs, m.id, niveau, duree);
    return { ...m, niveau, formule: tarif?.formule_id ?? 0, prix: niveau === "gratuit" ? 0 : tarif?.prix_xof };
  });
  const complet = lignes.length > 0 && lignes.every((l) => l.prix !== undefined);
  const { total, reduction } = totalSpecial(lignes.flatMap((l) => (l.prix ? [l.prix] : [])), reductions);

  function choisirClasse(c: ClasseProposee) {
    setRetirees(special ? choisies.filter((m) => !c.matieres.includes(m.id)).map((m) => m.name) : []);
    setCochees(cochees.filter((id) => c.matieres.includes(id)));
    setClasse(c);
    setFiltreClasse("");
    setFiltre("");
  }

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
        {classe ? (
          <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-emerald-700 bg-emerald-50 px-4 py-3">
            <input type="hidden" name="level_id" value={classe.id} />
            <strong className="text-base">{classe.name}</strong>
            <button type="button" onClick={() => { setClasse(null); setRetirees([]); }} className="min-h-11 px-2 font-bold text-vert-ci underline">Changer</button>
          </div>
        ) : (
          <>
            <input type="search" value={filtreClasse} onChange={(e) => setFiltreClasse(e.target.value)} aria-label="Chercher ta classe ou ta série"
              placeholder="Écris ta classe : Terminale D" className={CHAMP} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
            <p className="mt-2 text-slate-600">{classes.length} classes et séries. Fais glisser la liste, puis touche la tienne.</p>
            <div className={LISTE}>
              {GROUPES_CLASSES.map((groupe) => {
                const niveaux = visibles.filter((c) => groupeClasse(c.name) === groupe);
                return niveaux.length ? <div key={groupe}>
                  <p className="px-3 pt-2 text-xs font-bold text-slate-600">{groupe}</p>
                  {niveaux.map((c) => <label key={c.id} className={LIGNE}>
                    <input type="radio" name="level_id" value={c.id} required checked={false} onChange={() => choisirClasse(c)} /> {c.name}
                  </label>)}
                </div> : null;
              })}
              {visibles.length ? null : <p className="px-3 py-2">Aucune classe ne correspond.</p>}
            </div>
          </>
        )}
      </fieldset>

      {special ? (
        <fieldset className="text-sm">
          <legend className="font-bold">Tes matières</legend>
          <p className="mt-1 text-slate-600">
            {classe ? `Coche les matières que tu veux suivre en ${classe.name}, puis choisis Gratuit, Standard ou Premium pour chacune.` : "Coche les matières que tu veux. Choisis aussi ta classe : la liste montrera alors seulement ses matières."}
          </p>
          {retirees.length && classe ? (
            <p role="status" className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
              Pas enseigné en {classe.name}, donc retiré de ton choix : {retirees.join(", ")}.
            </p>
          ) : null}
          <input type="search" value={filtre} onChange={(e) => setFiltre(e.target.value)} aria-label="Chercher une matière"
            placeholder="Écris une matière, par exemple allemand" className={CHAMP} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
          <div className="mt-3"><AideNiveaux questions={questionsNiveaux(tarifs)} /></div>
          {durees.length > 1 ? (
            <label className="mt-3 block font-bold">Durée pour Standard et Premium
              <select value={duree} onChange={(e) => setDuree(Number(e.target.value))} className={CHAMP}>
                {durees.map((d) => <option key={d} value={d}>{nomDuree(d)}</option>)}
              </select>
            </label>
          ) : null}
          <p className="mt-2 text-slate-600">{choisies.length} matière{choisies.length > 1 ? "s" : ""} cochée{choisies.length > 1 ? "s" : ""} sur {MAX_MATIERES_SPECIAL} maximum.</p>
          <div className={CADRE}>
            {groupesMatieres(proposees.filter((m) => cochees.includes(m.id) || trouvees.includes(m)), (m) => m.name).map(([groupe, liste]) => <div key={groupe}>
              <p className="px-3 pt-2 text-xs font-bold text-slate-600">{groupe}</p>
              {liste.map((m) => <div key={m.id}>
                <label className={LIGNE}>
                  <input type="checkbox" checked={cochees.includes(m.id)} disabled={!cochees.includes(m.id) && cochees.length >= MAX_MATIERES_SPECIAL}
                    onChange={(e) => {
                      const coche = e.target.checked;
                      setCochees((avant) => coche ? [...new Set([...avant, m.id])].slice(0, MAX_MATIERES_SPECIAL) : avant.filter((i) => i !== m.id));
                    }} />
                  <span className="flex-1">{m.name}</span>
                </label>
                {cochees.includes(m.id) && tarifs.length ? (
                  <div className="px-3 pb-3 pt-1">
                    <ChoixNiveau groupe={`niveau-${m.id}`} matiere={m.name} valeur={niveauDe(m.id)}
                      prix={{ standard: tarifMatiere(tarifs, m.id, "standard", duree)?.prix_xof, premium: tarifMatiere(tarifs, m.id, "premium", duree)?.prix_xof }}
                      onChange={(n) => setNiveaux((avant) => ({ ...avant, [m.id]: n }))} />
                  </div>
                ) : null}
              </div>)}
            </div>)}
            {trouvees.length ? null : <p className="px-3 py-2">Aucune matière ne correspond.</p>}
          </div>
          {choisies.map((m) => <input key={m.id} type="hidden" name="matieres" value={m.id} />)}
          <input type="hidden" name="choix" value={lignes.map((l) => `${l.id}:${l.formule}`).join(",")} />
          <div aria-live="polite" className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-950">
            {!venteOuverte ? <p className="mb-2 text-sm">Tarifs indicatifs. La vente de Standard et Premium par matière est encore fermée.</p> : null}
            {choisies.length === 0 ? (
              <p>Coche au moins une matière.</p>
            ) : (
              <>
                <ul>
                  {lignes.map((l) => (
                    <li key={l.id} className="flex justify-between gap-3">
                      <span>{l.name} · {NOMS_NIVEAUX[l.niveau]}</span>
                      {l.prix !== undefined ? <strong className="whitespace-nowrap">{fcfa(l.prix)}</strong> : null}
                    </li>
                  ))}
                </ul>
                {complet ? (
                  <>
                    {reduction ? <p className="mt-1 flex justify-between gap-3"><span>{reduction.nom}</span><strong>−{Number(reduction.pct)} %</strong></p> : null}
                    <p className="mt-2 flex justify-between gap-3 border-t border-emerald-200 pt-2 text-base font-bold">
                      <span>{venteOuverte ? "Total" : "Total indicatif"}{duree && total ? ` pour ${nomDuree(duree)}` : ""}</span><span className="whitespace-nowrap">{fcfa(total)}</span>
                    </p>
                  </>
                ) : (
                  <p className="mt-2">
                    Un niveau choisi n’a pas de prix pour cette durée. Change de niveau ou de durée.
                  </p>
                )}
              </>
            )}
          </div>
        </fieldset>
      ) : null}
    </>
  );
}
