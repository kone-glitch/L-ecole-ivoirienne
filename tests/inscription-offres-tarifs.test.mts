import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore extension nécessaire à Node
import { MAX_MATIERES_SPECIAL, dureesProposees, tarifMatiere, tarifsCommuns, totalSpecial } from "../lib/special-total.ts";
// @ts-ignore extension nécessaire à Node
import { lireChoix, nomDuree } from "../lib/special-regles.ts";
// @ts-ignore extension nécessaire à Node
import { lireSuite } from "../app/verifier-telephone/suite.ts";

const tarifs = [
  { subject_id: 2, formule_id: 8, formule: "Standard, 1 mois", niveau: "standard" as const, duree_jours: 30, prix_xof: 1500 },
  { subject_id: 1, formule_id: 7, formule: "Standard, 1 semaine", niveau: "standard" as const, duree_jours: 7, prix_xof: 530 },
  { subject_id: 1, formule_id: 9, formule: "Premium, 1 semaine", niveau: "premium" as const, duree_jours: 7, prix_xof: 900 },
];

test("un prix par matière, par niveau et par durée", () => {
  assert.equal(MAX_MATIERES_SPECIAL, 20);
  assert.deepEqual(dureesProposees(tarifs), [7, 30]);
  assert.equal(tarifMatiere(tarifs, 1, "standard", 7)?.prix_xof, 530);
  assert.equal(tarifMatiere(tarifs, 1, "premium", 7)?.prix_xof, 900);
  assert.equal(tarifMatiere(tarifs, 2, "premium", 30), undefined);
  assert.deepEqual([7, 30, 12].map(nomDuree), ["1 semaine", "1 mois", "12 jours"]);
});

test("les niveaux choisis à l'inscription sont relus sans risque", () => {
  assert.deepEqual(lireChoix("3:7,5:0"), [{ matiere: 3, formule: 7 }, { matiere: 5, formule: 0 }]);
  for (const mauvais of [undefined, "", "3", "3:7;5:0", "3:-1", "3:7,", "<script>", Array(21).fill("1:1").join(",")]) assert.deepEqual(lireChoix(mauvais), []);
  assert.equal(lireSuite("/eleve/special?choix=3:7,5:0"), "/eleve/special?choix=3:7,5:0");
  assert.equal(lireSuite("/eleve/special?choix=//exemple.test"), null);
});

test("total du devis arrondi au multiple de 5 supérieur et réduction unique", () => {
  const reductions = [
    { nom: "Deux matières", min_matieres: 2, pct: 5 },
    { nom: "Promotion", min_matieres: 1, pct: 12.35 },
  ];
  assert.deepEqual(totalSpecial([], reductions), { total: 0, reduction: null });
  assert.deepEqual(totalSpecial([350, 1000], reductions), { total: 1185, reduction: reductions[1] });
  assert.equal(totalSpecial([200], [{ nom: "Remise", min_matieres: 1, pct: 90 }]).total, 200);
  assert.equal(totalSpecial([350, 350], []).total, 700);
});

test("avant le choix de la classe, seul un prix identique partout est affiché", () => {
  const t = (subject_id: number, prix_xof: number) => ({ subject_id, formule_id: 1, formule: "Semaine", niveau: "standard" as const, duree_jours: 7, prix_xof });
  const communs = tarifsCommuns([
    { matieres: [1, 2, 3], tarifs: [t(1, 350), t(2, 350), t(3, 350)] },
    { matieres: [1, 2, 3, 4], tarifs: [t(1, 350), t(2, 500), t(4, 350)] },
  ]);
  assert.deepEqual(communs.map((x) => [x.subject_id, x.prix_xof]), [[1, 350], [4, 350]]);
});
