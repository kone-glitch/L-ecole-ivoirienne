import test from "node:test";
import assert from "node:assert/strict";
import { totalTokensMesures } from "../lib/tokens-tuteur.ts";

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
