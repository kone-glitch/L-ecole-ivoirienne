import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore extension nécessaire à Node
import { MAX_MATIERES_SPECIAL, formulesClasse, formuleDisponible, prixMatiere, totalSpecial } from "../lib/special-total.ts";

const tarifs = [
  { subject_id: 2, formule_id: 8, formule: "Mensuel", duree_jours: 30, prix_xof: 1000 },
  { subject_id: 1, formule_id: 7, formule: "Hebdomadaire", duree_jours: 7, prix_xof: 350 },
  { subject_id: 1, formule_id: 8, formule: "Mensuel", duree_jours: 30, prix_xof: 1000 },
];

test("formules ordonnées et disponibles pour toutes les matières choisies", () => {
  assert.equal(MAX_MATIERES_SPECIAL, 20);
  assert.deepEqual(formulesClasse(tarifs).map((f) => f.formule_id), [7, 8]);
  assert.equal(prixMatiere(tarifs, 2, 7), undefined);
  assert.equal(prixMatiere(tarifs, 2, 8), 1000);
  assert.equal(formuleDisponible(tarifs, 7, [1, 2]), false);
  assert.equal(formuleDisponible(tarifs, 8, [1, 2]), true);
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
