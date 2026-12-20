import assert from "node:assert/strict";
import { test } from "node:test";
import { blocLeconPC, nomMatierePC, positionsAfficheesPC, positionsDuBlocPC } from "../lib/blocs-physique-chimie.ts";
import { nomLeconClassee } from "../lib/lecons.ts";
import { numerosAffiches } from "../lib/ordre-lecons.ts";

const physiques = [1, 2, 3, 4, 105, 106, 8, 9, 10, 11, 12, 5, 6, 7, 13];
const ordre = Object.freeze(Object.fromEntries([...physiques, 14, 22, 23, 41].map((no, i) => [no, i + 1])));

test("deux numérotations indépendantes, même liens de cours et de quiz", () => {
  const a = positionsAfficheesPC(10, 4, ordre, 14);
  const b = positionsAfficheesPC(10, 4, ordre, 13);
  assert.equal(nomLeconClassee(a, 14, "Leçon 16 : Les alcools"), "Leçon 1 : Les alcools");
  assert.equal(nomLeconClassee(a, 22, "Composés carbonylés"), "Leçon 2 : Composés carbonylés");
  assert.equal(nomLeconClassee(b, 13, "Réactions nucléaires provoquées"), "Leçon 15 : Réactions nucléaires provoquées");
  assert.equal(numerosAffiches(a)[41], 4);
  assert.deepEqual(Object.keys(b).map(Number).sort((x,y)=>x-y), [...physiques].sort((x,y)=>x-y));
  assert.equal(ordre[14], 16);
  assert.equal(blocLeconPC(10, 4, ordre, 14), "chimie");
  assert.equal(nomMatierePC("Physique-Chimie", 10, 4, ordre, 14), "Chimie");
  assert.equal(nomMatierePC("Physique-Chimie", 10, 4, ordre, 105), "Physique");
});

test("autres classes, autres matières, annexes et leçons non classées restent inchangées", () => {
  assert.equal(positionsAfficheesPC(10, 4, ordre, null), ordre);
  assert.equal(positionsAfficheesPC(10, 4, ordre, 99), ordre);
  assert.equal(positionsAfficheesPC(10, 5, ordre, 14), ordre);
  assert.equal(positionsDuBlocPC(11, 4, ordre, "chimie"), ordre);
  assert.equal(nomMatierePC("Physique-Chimie", 10, 4, ordre, null), "Physique-Chimie");
  assert.equal(blocLeconPC(10, 4, {}, 14), null);
});
