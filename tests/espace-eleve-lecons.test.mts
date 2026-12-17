import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore extension requise par Node
import { nomLecon, numeroLecon, parMatiere, titreLecon } from "../lib/lecons.ts";

test("les numéros historiques et les numéros structurés ont le même ordre", () => {
  assert.equal(numeroLecon(null, "Leçon n° 12 : Les suites"), 12);
  assert.equal(numeroLecon(null, "Lecon 03 : Fonctions"), 3);
  assert.equal(numeroLecon(5, "Leçon 3 : Fonctions"), 5);
  assert.equal(numeroLecon(null, "Exercice 4"), null);
  assert.equal(numeroLecon(null, "Leçon 201"), null);
  assert.equal(numeroLecon(NaN, null), null);
  const documents = [
    { matiere: "Mathématiques", titre: "Leçon 10 : Suites", numero: null },
    { matiere: "Mathématiques", titre: "Fonctions", numero: 2 },
    { matiere: "Mathématiques", titre: "Autre", numero: null },
  ];
  const groupes = parMatiere(documents, (d: typeof documents[number]) => d.matiere,
    (d: typeof documents[number]) => numeroLecon(d.numero, d.titre));
  assert.deepEqual(groupes[0][1].map((d) => d.titre), ["Fonctions", "Leçon 10 : Suites", "Autre"]);
});

test("les intitulés évitent de répéter le mot leçon", () => {
  assert.equal(titreLecon(2, "Leçon : Les suites"), "Leçon 2 : Les suites");
  assert.equal(titreLecon(2, "Leçon n° 2 : Les suites"), "Leçon n° 2 : Les suites");
  assert.equal(nomLecon(null, "Leçon : Les suites"), "Leçon : Les suites");
  assert.equal(nomLecon(null, null), null);
});

test("les contenus d'un même numéro ont un ordre secondaire déterministe", () => {
  const documents = [
    { matiere: "Mathématiques", titre: "Exercice", numero: 1, type: "exercice" },
    { matiere: "Mathématiques", titre: "Cours", numero: 1, type: "cours" },
    { matiere: "Mathématiques", titre: "Complément", numero: null, type: "cours" },
  ];
  const groupes = parMatiere(
    documents,
    (d) => d.matiere,
    (d) => d.numero,
    (a, b) => a.type.localeCompare(b.type),
  );
  assert.deepEqual(groupes[0][1].map((d) => d.titre), ["Cours", "Exercice", "Complément"]);
});
