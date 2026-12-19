import assert from "node:assert/strict";
import test from "node:test";
import katex from "katex";
import { fractionsDansFormule, fractionsExplicites } from "../lib/fractions-explicites.ts";

test("affiche un quotient algébrique empilé, et garde la ponctuation", () => {
  const source = "Donc : (2x + 1) / (x − 1).";
  const attendu = "Donc : $\\frac{2x + 1}{x - 1}$.";
  assert.equal(fractionsExplicites(source), attendu);
  assert.match(katex.renderToString(attendu.split("$")[1], { throwOnError: true }), /<mfrac>/);
});

test("garde la valeur exacte des puissances et des nombres décimaux", () => {
  assert.equal(fractionsExplicites("(x^10 − 0,5)/(x² + 1)"), "$\\frac{x^{10} - 0{,}5}{x^{2} + 1}$");
});

test("ne touche pas aux dates, liens, quotients chaînés ou expressions non délimitées", () => {
  for (const source of ["19/12/2026", "https://exemple.test/(x+1)/(x-1)", "2x+1/x-1", "(x+1)/(x-1) / 2", "2 / (x+1)/(x-1)", "(x y)/(x-1)", "(oui)/(non)"]) {
    assert.equal(fractionsExplicites(source), source);
  }
});

test("affiche les deux fractions de la fiche Limites et continuité", () => {
  const source = "(2x^2+3x-4)/(x+1)-(2x+1)=-5/(x+1)";
  const code = fractionsDansFormule(source);
  assert.equal(code, "\\frac{2x^{2}+3x-4}{x+1}-(2x+1)=-\\frac{5}{x+1}");
  assert.equal(katex.renderToString(code, { throwOnError: true }).match(/<mfrac>/g)?.length, 2);
  assert.equal(fractionsDansFormule("\\text{(x+1)/(x-1)}"), "\\text{(x+1)/(x-1)}");
});

test("ne déplace pas un exposant ou un indice, même séparé par des espaces", () => {
  for (const source of ["2^ 5/(x+1)", "5/(x+1) ^2", "2^ (x+1)/(x-1)", "(x+1)/(x-1) ^2"]) {
    assert.equal(fractionsDansFormule(source), source);
  }
});
