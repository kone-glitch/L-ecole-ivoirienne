import assert from "node:assert/strict";
import test from "node:test";
import { fichierCopie, texteCopie } from "../lib/copie.ts";

const copie = {
  titre: "Examen <essai>", matiere: "Maths", score: 2.5, total: 4,
  lignes: [
    { question: "Calcule $\\frac{1}{2} + \\frac{1}{2}$", choix: ["1", "<script>alert(1)</script>"], correct: 0, choisi: 1, explication: "On ajoute.", notion: null, exercice: "Exercice 1\nÉnoncé commun" },
    { question: "Deuxième", choix: ["a", "b"], correct: 1, choisi: null, explication: null, notion: null, exercice: "Exercice 1\nÉnoncé commun" },
  ],
};

test("copie pour le tuteur : question, réponses, corrigé et réponse de l'élève", () => {
  const texte = texteCopie(copie);
  assert.ok(texte.includes("note de l'élève : 2,5/4") && texte.includes("Bonne réponse : A\nRéponse de l'élève : B\nCorrigé : On ajoute."));
  assert.ok(texte.includes("Réponse de l'élève : aucune"));
  assert.equal(texte.match(/EXERCICE/g)?.length, 1, "un énoncé commun n'est écrit qu'une fois");
});

test("fichier pour l'appareil : autonome, formules comprises, sans code injecté", () => {
  const html = fichierCopie(copie, "16 décembre 2026");
  assert.ok(html.includes("<math") && html.includes("Bonne réponse") && html.includes("Ta réponse") && html.includes("Tu n’avais pas répondu"));
  assert.ok(!html.includes("<script") && html.includes("Examen &lt;essai&gt;"));
  assert.ok(!/(src|href)=/.test(html), "rien à charger sur internet");
});

test("giga examen : le sujet seul", () => {
  const giga = { titre: "Giga", score: 12, total: 20, lignes: [], sujet: "Résous $x = 2$." };
  assert.ok(texteCopie(giga).includes("Sujet :\nRésous") && fichierCopie(giga, "x").includes("<h2>Sujet</h2>"));
});
