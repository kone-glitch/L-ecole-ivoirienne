import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// @ts-ignore extension nécessaire à Node
import { MAX_MATIERES_SPECIAL, dureesProposees, niveauDepart, nomRythme, tarifMatiere, totalSpecial } from "../lib/special-total.ts";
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

test("au plus 2 matières gratuites, les suivantes sont payantes", () => {
  const prix = { standard: 530, premium: 930 };
  assert.deepEqual([0, 1, 2, 5].map((n) => niveauDepart(n, prix)), ["gratuit", "gratuit", "standard", "standard"]);
  assert.equal(niveauDepart(2, { premium: 930 }), "premium");
  assert.equal(niveauDepart(2, {}), null);
  assert.deepEqual([1, 7, 30, 365].map(nomRythme), ["Journalière", "Hebdomadaire", "Mensuelle", "Annuelle"]);
  const action = readFileSync(new URL("../app/inscription-eleve/actions.ts", import.meta.url), "utf8");
  assert.ok(action.indexOf("MAX_MATIERES_GRATUITES && special") < action.indexOf("await creerCompteEleve("), "refusé avant la création du compte");
});

test("après l'inscription, la page de paiement est le seul autre retour accepté", () => {
  assert.equal(lireSuite("/eleve/special/paiement?choix=3:7,5:0"), "/eleve/special/paiement?choix=3:7,5:0");
  assert.equal(lireSuite("/eleve/special/paiement/../../admin"), null);
});
