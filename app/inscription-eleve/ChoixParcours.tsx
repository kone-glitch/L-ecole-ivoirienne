"use client";

import { useState } from "react";
import { MAX_MATIERES_GRATUITES, dureesProposees, niveauDepart, nomRythme, questionsNiveaux, tarifMatiere, totalSpecial, type Reduction, type TarifClasse } from "@/lib/special-total";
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
  const [cochees, setCochees] = useState<number[]>([]);
  const [niveaux, setNiveaux] = useState<Record<number, NiveauChoisi>>({});
  const [dureeChoisie, setDuree] = useState<number | null>(null);
  const [retirees, setRetirees] = useState<string[]>([]);

  const visibles = classes.filter((c) => simple(c.name).includes(simple(filtreClasse)));
  const proposees = classe ? matieres.filter((m) => classe.matieres.includes(m.id)) : [];
  const choisies = proposees.filter((m) => cochees.includes(m.id));
  const tarifs = classe?.tarifs ?? [];
  const durees = dureesProposees(tarifs);
  const duree = durees.find((d) => d === dureeChoisie) ?? durees.find((d) => d === 30) ?? durees[0];
  const niveauDe = (id: number) => niveaux[id] ?? "gratuit";
  const gratuites = choisies.filter((m) => niveauDe(m.id) === "gratuit").length;
  const prixDe = (id: number) => ({ standard: tarifMatiere(tarifs, id, "standard", duree)?.prix_xof, premium: tarifMatiere(tarifs, id, "premium", duree)?.prix_xof });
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
  }

  function cocher(id: number, coche: boolean) {
    if (!coche) return setCochees(cochees.filter((i) => i !== id));
    const niveau = niveauDepart(gratuites, prixDe(id));
    if (!niveau) return;
    setNiveaux({ ...niveaux, [id]: niveau });
    setCochees([...new Set([...cochees, id])]);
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

      {special && !classe ? <p className="text-sm text-slate-600">Touche ta classe : tes matières apparaîtront ici.</p> : null}
      {special && classe ? (
        <fieldset className="text-sm">
          <legend className="font-bold">Tes matières en {classe.name}</legend>
          {retirees.length ? (
            <p role="status" className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
              Pas enseigné en {classe.name}, donc retiré de ton choix : {retirees.join(", ")}.
            </p>
          ) : null}
          <div className={CADRE}>
            {groupesMatieres(proposees, (m) => m.name).map(([groupe, liste]) => <div key={groupe}>
              <p className="px-3 pt-2 text-xs font-bold text-slate-600">{groupe}</p>
              {liste.map((m) => {
                const cochee = cochees.includes(m.id);
                return <div key={m.id}>
                  <label className={LIGNE}>
                    <input type="checkbox" checked={cochee} disabled={!cochee && niveauDepart(gratuites, prixDe(m.id)) === null}
                      onChange={(e) => cocher(m.id, e.target.checked)} />
                    <span className="flex-1">{m.name}</span>
                  </label>
                  {cochee ? (
                    <div className="px-3 pb-3 pt-1">
                      <ChoixNiveau groupe={`niveau-${m.id}`} matiere={m.name} valeur={niveauDe(m.id)} prix={prixDe(m.id)}
                        gratuitFerme={niveauDe(m.id) !== "gratuit" && gratuites >= MAX_MATIERES_GRATUITES}
                        onChange={(n) => setNiveaux({ ...niveaux, [m.id]: n })} />
                    </div>
                  ) : null}
                </div>;
              })}
            </div>)}
            {proposees.length ? null : <p className="px-3 py-2">Les matières de cette classe ne sont pas encore réglées.</p>}
          </div>
          <p role="status" className="mt-2 font-bold">{gratuites} matière{gratuites > 1 ? "s" : ""} gratuite{gratuites > 1 ? "s" : ""} sur {MAX_MATIERES_GRATUITES}. Les autres sont payantes.</p>
          {durees.length > 1 ? (
            <div role="radiogroup" aria-label="Durée pour Standard et Premium" className="mt-3">
              <p className="font-bold">Durée pour Standard et Premium</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {durees.map((d) => (
                  <label key={d} className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-2 py-2 text-center font-bold has-[:checked]:border-emerald-700 has-[:checked]:bg-emerald-700 has-[:checked]:text-white has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-emerald-700">
                    <input type="radio" name="duree-special" className="sr-only" checked={duree === d} onChange={() => setDuree(d)} />
                    {nomRythme(d)}
                  </label>
                ))}
              </div>
            </div>
          ) : null}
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
          <div className="mt-3 text-slate-700"><AideNiveaux questions={questionsNiveaux(tarifs)} /></div>
        </fieldset>
      ) : null}
    </>
  );
}
