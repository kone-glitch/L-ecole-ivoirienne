import test from "node:test";
import assert from "node:assert/strict";
import { conversionAffichage, texteEquivalences, lireEquivalencesTokens, estimerSyllabes, lireTauxSyllabes, totalTokensMesures } from "../lib/tokens-tuteur.ts";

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

test("les coefficients d’affichage sont réglables sous forme X tokens = Y syllabes ou Z mots", () => {
  const both = lireEquivalencesTokens("100", "83,5", "40");
  assert.deepEqual(both, { tokens: 100, syllabes: 83.5, mots: 40 });
  assert.equal(both && texteEquivalences(200, both), "≈ 167 syllabes ou 80 mots (estimation)");
  const onlyWords = lireEquivalencesTokens("10", "", "4");
  assert.equal(onlyWords && texteEquivalences(30, onlyWords), "≈ 12 mots (estimation)");
  assert.equal(lireEquivalencesTokens("0", "1", ""), null);
  assert.equal(lireEquivalencesTokens("3", "-5", ""), null);
  assert.equal(lireEquivalencesTokens("2", "", "1,12345"), null);
  assert.equal(texteEquivalences(500, { tokens: 100, syllabes: null, mots: null }), null);
  assert.equal(texteEquivalences(null, { tokens: 100, syllabes: 50, mots: null }), null);
});

test("conserve l’ancien réglage avant la migration et distingue un champ volontairement vide", () => {
  assert.deepEqual(conversionAffichage({ syllables_per_token: 1.5 }), { tokens: 1, syllabes: 1.5, mots: null });
  assert.deepEqual(conversionAffichage({ conversion_tokens: 30, conversion_syllables: null, conversion_words: "9.5", syllables_per_token: 1.5 }),
    { tokens: 30, syllabes: null, mots: 9.5 });
});
