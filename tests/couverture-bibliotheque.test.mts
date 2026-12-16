import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore extension nécessaire à Node
import { couvertureBibliotheque } from "../lib/couverture-bibliotheque.ts";

test("la couverture compte uniquement les contenus publiés des matières prévues", () => {
  const c = couvertureBibliotheque([{ level_id: 1, subject_id: 2 }], [
    { level_id: 1, subject_id: 2, published: true },
    { level_id: 1, subject_id: 2, published: false },
    { level_id: 1, subject_id: null, published: true },
  ]);
  assert.equal(c.applicable(1, 2), true);
  assert.equal(c.applicable(1, 3), false);
  assert.equal(c.compter(1, 2), 1);
  assert.equal(c.compter(1, 3), 0);
  assert.equal(c.applicable(2, 3), true);
});
