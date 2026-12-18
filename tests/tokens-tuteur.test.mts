import test from "node:test";
import assert from "node:assert/strict";
import { estimerSyllabes, lireTauxSyllabes, totalTokensMesures } from "../lib/tokens-tuteur.ts";

test("le compteur additionne l’entrée et la sortie signalées", () => {
  assert.equal(totalTokensMesures([{ input_tokens: 12, output_tokens: 5 }, { input_tokens: 3, output_tokens: null }], 2), 20);
});
test("zéro vraie activité et données indisponibles restent distincts", () => {
  assert.equal(totalTokensMesures([], 0), 0);
  assert.equal(totalTokensMesures(null, null), null);
  assert.equal(totalTokensMesures([{ input_tokens: null, output_tokens: null }], 1), null);
});
test("les réponses tronquées ou invalides ne produisent pas de faux total", () => {
  assert.equal(totalTokensMesures([{ input_tokens: 12, output_tokens: 5 }], 2), null);
  assert.equal(totalTokensMesures([{ input_tokens: 12, output_tokens: -5 }], 1), null);
});

test("le taux est facultatif, accepte une virgule et n'est pas imposé", () => {
  assert.deepEqual(lireTauxSyllabes(""), { ok: true, valeur: null });
  assert.deepEqual(lireTauxSyllabes("1,25"), { ok: true, valeur: 1.25 });
  assert.deepEqual(lireTauxSyllabes("0"), { ok: false });
  assert.deepEqual(lireTauxSyllabes("101"), { ok: false });
  assert.deepEqual(lireTauxSyllabes("1e1"), { ok: false });
  assert.deepEqual(lireTauxSyllabes(null), { ok: false });
});
test("la conversion ne modifie pas le total et reste une estimation", () => {
  assert.equal(estimerSyllabes(90, 1.25), 113);
  assert.equal(estimerSyllabes(90, null), null);
  assert.equal(estimerSyllabes(null, 1.25), null);
  assert.equal(estimerSyllabes(90, Infinity), null);
});
