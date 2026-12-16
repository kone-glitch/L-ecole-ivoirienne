// Promesses publiques et pages légales. Lancer avec : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { avantagesOffre } from "../lib/abonnements-affichage.ts";
import { textesHonnetes } from "../lib/promesses.ts";
import { champsManquants, conditionsAcceptees, EDITEUR, LEGAL_PUBLIE, textesPublies } from "../lib/legal.ts";

const limites = { tier: "standard", ai_questions_per_day: 30, quizzes_per_day: null, max_children: 2, can_download: true, detailed_ai: false, full_dashboard: true };

test("bibliothèque vide : aucune offre n'annonce de cours ni de documents", () => {
  for (const can_download of [true, false]) {
    const vide = avantagesOffre({ ...limites, can_download }, false).join(" ");
    assert.doesNotMatch(vide, /cours|annale|document/i);
    assert.match(avantagesOffre({ ...limites, can_download }, true).join(" "), /Documents publiés pour ta classe/);
  }
});

test("accueil : les textes d'origine deviennent exacts, ceux de l'administrateur sont gardés", () => {
  const origine = { reassurance: "a", coursesTitle: "b", coursesText: "c", closingText: "d" };
  const textes = { ...origine, closingText: "Texte choisi", heroTitle: "Titre" };
  assert.deepEqual(textesHonnetes(textes, origine, true), textes);
  const r = textesHonnetes(textes, origine, false);
  assert.equal(r.closingText, "Texte choisi");
  assert.equal(r.heroTitle, "Titre");
  assert.match(r.coursesTitle, /en préparation/);
});

test("pages légales : jamais publiées si l'identité est incomplète ou le texte non validé", () => {
  const complet = Object.fromEntries(Object.keys(EDITEUR).map((c) => [c, "x"])) as typeof EDITEUR;
  assert.equal(textesPublies(complet, true), true);
  assert.equal(textesPublies(complet, false), false);
  assert.equal(textesPublies({ ...complet, rccm: " " }, true), false);
  if (champsManquants(EDITEUR).length) {
    assert.equal(LEGAL_PUBLIE, false);
    // La case n'est pas affichée : l'inscription ne doit pas être bloquée.
    assert.equal(conditionsAcceptees(new FormData()), true);
  }
});
