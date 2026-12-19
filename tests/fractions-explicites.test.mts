import assert from "node:assert/strict";
import test from "node:test";
import katex from "katex";
import { fractionsExplicites, rapportsExplicites } from "../lib/fractions-explicites.ts";
import { fractionsDansFormule } from "../lib/fractions-formules.ts";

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
  assert.equal(code, "\\frac{2x^2+3x-4}{x+1}-(2x+1)=-\\frac{5}{x+1}");
  assert.equal(katex.renderToString(code, { throwOnError: true }).match(/<mfrac>/g)?.length, 2);
  assert.equal(fractionsDansFormule("\\text{(x+1)/(x-1)}"), "\\text{(x+1)/(x-1)}");
});


test("conserve la portée des puissances dans un quotient", () => {
  assert.equal(fractionsDansFormule("2^ 5/(x+1)"), "\\frac{2^5}{x+1}");
  assert.equal(fractionsDansFormule("5/(x+1) ^2"), "\\frac{5}{(x+1)^2}");
  assert.equal(fractionsDansFormule("81^{3/4}=27"), "81^{\\frac{3}{4}}=27");
  assert.equal(fractionsDansFormule("2^ (x+1)/(x-1)"), "2^ (x+1)/(x-1)");
});
test("empile les autres quotients effectivement présents dans les cours", () => {
  const exemples = [
    ["\\pi/2", "\\frac{\\pi}{2}"],
    ["[1/4,1]", "[\\frac{1}{4},1]"],
    ["(23/6;2)", "(\\frac{23}{6};2)"],
    ["x^3/3", "\\frac{x^3}{3}"],
    ["f(x)/x\\to 0", "\\frac{f(x)}{x}\\to 0"],
    ["\\lim_{x\\to 3}(x^2-2x-3)/(x-3)", "\\lim_{x\\to 3}\\frac{x^2-2x-3}{x-3}"],
    ["x^2\\sin(3/x)", "x^2\\sin(\\frac{3}{x})"],
    ["(3-1/x+4/x^2)/(5+1/x^2)", "\\frac{3-\\frac{1}{x}+\\frac{4}{x^2}}{5+\\frac{1}{x^2}}"],
  ];
  for (const [source, attendu] of exemples) {
    assert.equal(fractionsDansFormule(source), attendu, source);
    assert.match(katex.renderToString(attendu, { throwOnError: true }), /<mfrac>/);
  }
});
test("garde les dates, les unités, les notations conditionnelles et les quotients ambigus", () => {
  for (const source of ["19/12/2026", "a / b / c", "a/bc", "\\text{kg/h}", "\\mathrm{m/s}", "\\frac{1}{2}", "https://exemple.test/a/b", "P(A / B)"]) {
    assert.equal(fractionsDansFormule(source), source);
  }
  assert.equal(fractionsDansFormule("P(A/B)=1/2"), "P(A/B)=\\frac{1}{2}");
  assert.equal(rapportsExplicites("Le rapport f(x)/x, la forme 0/0 et une vitesse en m/s."), "Le rapport $\\frac{f(x)}{x}$, la forme $\\frac{0}{0}$ et une vitesse en m/s.");
});

test("traite les racines, les valeurs absolues et le différentiel sans les mélanger", () => {
  const exemples = [
    ["\\sqrt{25x^2+x}/x=-\\sqrt{25+1/x}", "\\frac{\\sqrt{25x^2+x}}{x}=-\\sqrt{25+\\frac{1}{x}}"],
    ["|x|/x=-1", "\\frac{|x|}{x}=-1"],
    ["\\sin^3(4x)/3", "\\frac{\\sin^3(4x)}{3}"],
    ["\\int_0^1(2x+1)/(1+x+x^2) dx", "\\int_0^1\\frac{2x+1}{1+x+x^2} dx"],
    ["AC/AB", "\\frac{AC}{AB}"],
  ];
  for (const [source, attendu] of exemples) {
    assert.equal(fractionsDansFormule(source), attendu, source);
    assert.match(katex.renderToString(attendu, { throwOnError: true }), /<mfrac>/);
  }
});

test("respecte la portée confirmée dans les anciens corrigés", () => {
  assert.equal(fractionsDansFormule("a_n=\\sin n/n"), "a_n=\\frac{\\sin n}{n}");
  assert.equal(fractionsDansFormule("x^2\\ln x/2-x^2/4"), "\\frac{x^2\\ln x}{2}-\\frac{x^2}{4}");
  assert.equal(fractionsDansFormule("v'/\\cos^2 v"), "\\frac{v'}{\\cos^2 v}");
});
