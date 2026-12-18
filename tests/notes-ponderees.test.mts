import assert from "node:assert/strict";
import test from "node:test";
import { bilanPondere, type Essai, type TypeNote } from "../lib/suivi-quiz.ts";

const n = (quizId: string, categorie: TypeNote, score: number, total = 20, jour = "18"): Essai => ({
  id: `${quizId}-${jour}`, quizId, categorie, score, total, date: `2026-12-${jour}T18:00:00Z`, titre: quizId, matiere: "Français",
});
test("calcule par catégorie puis applique les coefficients, indépendamment du nombre de notes", () => {
  const b = bilanPondere([n("q1","quiz",6,10), n("q2","quiz",16),
    n("d","devoir",8,10), n("bl","examen_blanc",14), n("gr","grand_examen",18)]);
  assert.deepEqual(b.categories.map((c) => [c.moyenne,c.coefficient]), [[14,1],[16,2],[14,2],[18,3]]);
  assert.equal(b.moyenne,16);
});
test("le dernier essai compte ; catégorie absente ou ancienne inconnue ne vaut pas zéro", () => {
  const b = bilanPondere([n("q","quiz",8,10,"17"), n("q","quiz",5,10), n("d","devoir",14),
    n("historique","examen_non_classe",0), n("invalide","grand_examen",0,0)]);
  assert.equal(b.moyenne,12.7);
  assert.equal(b.anciennesNonClassees,1);
  assert.equal(b.categories[3].moyenne,null);
  assert.equal(bilanPondere([]).moyenne,null);
  assert.equal(bilanPondere([n("zero","quiz",0)]).moyenne,0);
});
