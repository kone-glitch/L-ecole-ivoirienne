import test from "node:test";
import assert from "node:assert/strict";
import { ageAu, dateNaissanceValide, estMajeur } from "../lib/age.ts";

const aujourdHui = new Date(Date.UTC(2026, 11, 18));

test("l’âge est calculé à partir de la date d’anniversaire", () => {
  assert.equal(ageAu("2008-12-18", aujourdHui), 18);
  assert.equal(ageAu("2008-12-19", aujourdHui), 17);
  assert.equal(estMajeur("2008-12-18", aujourdHui), true);
  assert.equal(estMajeur("2008-12-19", aujourdHui), false);
});

test("les dates de naissance futures ou impossibles sont refusées", () => {
  assert.equal(dateNaissanceValide("2026-02-30").ok, false);
  assert.equal(dateNaissanceValide("2027-01-01").ok, false);
  assert.equal(dateNaissanceValide("2008-12-18").ok, true);
});

