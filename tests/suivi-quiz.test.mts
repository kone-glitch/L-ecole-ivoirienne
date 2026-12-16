// Tests locaux : notes fictives.
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore extension requise par Node
import { bilan, bilanLisible, derniersEssais, notionsFragiles, pasFaits, progres, tendance } from "../lib/suivi-quiz.ts";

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
    { matiere: "Français", quiz: 1, moyenne: 15, fausses: 0, sautees: 0, tendance: null },
    { matiere: "Maths", quiz: 2, moyenne: 13, fausses: 0, sautees: 0, tendance: "hausse" },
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

test("notions : regroupées, classées, selon le dernier essai seulement", () => {
  const avec = (e: ReturnType<typeof essai>, notions: Record<string, number>, fausses = 0, sautees = 0) =>
    ({ ...e, bilan: { justes: 1, fausses, sautees, notions } });
  const essais = [
    avec(essai("a1", "A", 1, 4, 1), { Thalès: 1, Aires: 1 }, 1, 1),
    avec(essai("b1", "B", 1, 4, 2), { thalès: 1 }, 2, 1),
    avec(essai("f1", "F", 4, 4, 3, "Français"), {}),
    essai("g", "G", 12, 20, 4), // giga examen, sans bilan
  ];
  assert.deepEqual(notionsFragiles(essais), [
    { notion: "thalès", matiere: "Maths", erreurs: 2 },
    { notion: "Aires", matiere: "Maths", erreurs: 1 },
  ]);
  const maths = bilan(essais).matieres.find((m) => m.matiere === "Maths");
  assert.deepEqual([maths?.fausses, maths?.sautees], [3, 2]);
  // Refait sans erreur : ses notions disparaissent.
  assert.deepEqual(notionsFragiles([...essais, avec(essai("a2", "A", 4, 4, 5), {})]), [{ notion: "thalès", matiere: "Maths", erreurs: 1 }]);
  assert.deepEqual(notionsFragiles([]), []);
});

test("bilan en toutes lettres", () => {
  const b = (justes: number, fausses: number, sautees: number) => bilanLisible({ justes, fausses, sautees, notions: {} });
  assert.equal(b(12, 3, 2), "12 justes, 3 fausses, 2 sautées");
  assert.equal(b(1, 1, 0), "1 juste, 1 fausse");
  assert.equal(b(0, 0, 1), "0 juste, 1 sautée");
});

test("tendance : monte, baisse, stable, et rien avec une seule note", () => {
  const de = (...notes: number[]) => tendance(notes.map((n, i) => essai(`n${i}`, `Q${i}`, n, 20, i + 1)));
  assert.equal(de(), null);
  assert.equal(de(18), null);
  assert.equal(de(8, 12), "hausse");
  assert.equal(de(12, 8), "baisse");
  assert.equal(de(12, 12.5), "stable");
  assert.equal(de(2, 2, 2, 10, 10, 10, 10, 10, 10), "stable", "seules les 6 dernières notes comptent");
  assert.equal(tendance([essai("x", "X", 0, 0, 1), essai("y", "Y", 5, 10, 2)]), null, "une épreuve sans points ne compte pas");
});

test("pas faits : seulement ce que l'élève pouvait passer et n'a pas fait", () => {
  const quiz = (id: string, plus: object = {}) => ({
    id, titre: id, matiere: "Maths", matiereId: 1, offre: "standard", publie: true, examen: false, giga: false,
    creeLe: "2026-12-05T08:00:00Z", ouvreLe: null, fermeLe: null, notesLe: null, ...plus,
  });
  const examen = (id: string, ouvreLe: string, fermeLe: string, plus: object = {}) => quiz(id, { examen: true, ouvreLe, fermeLe, ...plus });
  const liste = pasFaits(
    [
      quiz("jamais"),
      quiz("fait"),
      quiz("verrouille", { publie: false }),
      quiz("premium", { offre: "premium" }),
      quiz("autre-matiere", { matiereId: 2 }),
      quiz("avant-inscription", { creeLe: "2026-11-01T08:00:00Z" }),
      examen("manque", "2026-12-06T08:00:00Z", "2026-12-07T08:00:00Z"),
      examen("manque-recent", "2026-12-08T08:00:00Z", "2026-12-09T08:00:00Z"),
      examen("passe", "2026-12-06T08:00:00Z", "2026-12-07T08:00:00Z"),
      examen("encore-ouvert", "2026-12-09T08:00:00Z", "2026-12-11T08:00:00Z"),
      examen("ancien", "2026-11-01T08:00:00Z", "2026-11-02T08:00:00Z"),
      examen("giga-en-attente", "2026-12-06T08:00:00Z", "2026-12-07T08:00:00Z", { giga: true }),
      examen("giga-manque", "2026-12-05T08:00:00Z", "2026-12-06T08:00:00Z", { giga: true, notesLe: "2026-12-08T08:00:00Z" }),
    ],
    new Set(["fait", "passe"]),
    (matiere, offre) => matiere === 1 && offre !== "premium",
    "2026-12-01T00:00:00Z",
    Date.parse("2026-12-10T08:00:00Z"),
  );
  assert.deepEqual(liste.map((e) => e.id), ["manque-recent", "manque", "giga-manque", "jamais"]);
  assert.equal(pasFaits([quiz("a")], new Set(), () => true, null).length, 1, "date d'inscription illisible");
});
