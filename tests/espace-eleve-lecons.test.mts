import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore extension requise par Node
import { classerRessources, estSujetBacGeneral, estSujetTypeBac, nomLecon, numeroLecon, numeroLeconCanonique, parMatiere, titreLecon } from "../lib/lecons.ts";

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

test("le classement suit le programme et ne transforme pas un sujet transversal en leçon", () => {
  const programme = [
    { numero: 1, titre: "Nombres complexes" },
    { numero: 2, titre: "Fonctions" },
  ];
  assert.equal(numeroLeconCanonique(17, "Sujet", "lei-tle-maths-1-premium", programme), 1);
  assert.equal(numeroLeconCanonique(17, "Sujet", null, programme), null);
  assert.equal(estSujetTypeBac("exercice", "Nombres complexes · Évaluation type BAC corrigée"), true);
  assert.equal(estSujetBacGeneral("examen_blanc", "Sujet BAC général"), true);

  const ressources = [
    { id: "cours", title: "Nombres complexes", type: "cours", no: 1, cle: "lei-tle-maths-1-gratuit" },
    { id: "exercice", title: "Nombres complexes · Exercices corrigés", type: "exercice", no: 1, cle: "lei-tle-maths-1-standard" },
    { id: "bac-type", title: "Nombres complexes · Évaluation type BAC corrigée", type: "exercice", no: 17, cle: "lei-tle-maths-1-premium" },
    { id: "bac-general", title: "Sujet BAC général, toutes les leçons", type: "annale", no: 17, cle: null },
  ];
  const groupes = classerRessources(ressources, {
    programme,
    numero: (r) => r.no,
    titre: (r) => r.title,
    type: (r) => r.type,
    cleLecon: (r) => r.cle,
  });
  assert.deepEqual(groupes.lecons.map((g) => g.numero), [1]);
  assert.deepEqual(groupes.lecons[0].ressources.map((r) => r.id), ["cours", "exercice"]);
  assert.deepEqual(groupes.sujetsTypeBac.map((g) => [g.numero, g.ressources[0].id]), [[1, "bac-type"]]);
  assert.deepEqual(groupes.bacGeneral.map((r) => r.id), ["bac-general"]);
});
