// Tests locaux : notes fictives.
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore extension requise par Node
import { bilan, derniersEssais, notionsFragiles, progres } from "../lib/suivi-quiz.ts";

const essai = (id: string, quizId: string | null, score: number, total: number, jour: number, matiere = "Maths") => ({
  id, quizId, titre: `Quiz ${quizId ?? "supprimé"}`, matiere, score, total, date: `2026-12-${String(jour).padStart(2, "0")}T10:00:00Z`,
});
const ESSAIS = [
  essai("a1", "A", 2, 10, 1),
  essai("a2", "A", 8, 10, 3),
  essai("b1", "B", 1, 2, 2),
  essai("f1", "F", 3, 4, 4, "Français"),
];

test("moyennes : dernière note de chaque quiz, par matière", () => {
  const b = bilan(ESSAIS);
  assert.equal(b.moyenne, 13.7); // (16 + 10 + 15) / 3
  assert.deepEqual([b.quiz, b.essais], [3, 4]);
  assert.deepEqual(b.matieres, [
    { matiere: "Français", quiz: 1, moyenne: 15 },
    { matiere: "Maths", quiz: 2, moyenne: 13 },
  ]);
  assert.deepEqual(derniersEssais(ESSAIS).map((e) => e.id), ["f1", "a2", "b1"]);
  assert.equal(bilan([]).moyenne, null);
});

test("progrès : comparé à l'essai précédent du même quiz seulement", () => {
  const p = progres([...ESSAIS, essai("a3", "A", 7, 10, 5)]);
  assert.deepEqual([p.get("a1"), p.get("a2"), p.get("a3"), p.get("b1")], [null, 12, -2, null]);
  // Un quiz supprimé garde son suivi grâce à son titre.
  const s = progres([essai("x", null, 1, 2, 1), essai("y", null, 2, 2, 2)]);
  assert.equal(s.get("y"), 10);
});

test("notions : regroupées, classées, sans les réponses justes", () => {
  const l = (notion: string | null, choisi: number | null) => ({ notion, choisi, correct: 0 });
  assert.deepEqual(
    notionsFragiles([
      { matiere: "Maths", detail: [l("Thalès", 1), l("Pythagore", 0), l(null, 1)] },
      { matiere: "Maths", detail: [l("thalès", null), l("Aires", 2)] },
      { matiere: "Français", detail: [l("Accords", 0)] },
    ]),
    [
      { notion: "Thalès", matiere: "Maths", erreurs: 2 },
      { notion: "Aires", matiere: "Maths", erreurs: 1 },
    ],
  );
  assert.deepEqual(notionsFragiles([]), []);
});
