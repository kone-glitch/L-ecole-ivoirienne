import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import katex from "katex";
import { notationScolaire } from "../lib/notation-scolaire.ts";
import { ficheTuteurLisible, ID_FICHE_TUTEUR, urlFicheTuteur } from "../lib/fiche-tuteur-lecture.ts";

const cours = "c4d58cd6-1234-4567-8abc-ea8ca1d5b7a1";
const conversation = "42dbbaf2-1234-4567-8abc-ea8ca1d5b7a1";
const heure = Date.parse("2026-12-19T18:00:00Z");

test("les notations simples donnent une fraction, une racine, un exposant accessibles", () => {
  const texte = notationScolaire("12/18 = 2/3 ; AB/AC ; √49 = 7 ; 2³ = 8");
  assert.equal(texte, "$\\frac{12}{18}$ = $\\frac{2}{3}$ ; $\\frac{AB}{AC}$ ; $\\sqrt{49}$ = 7 ; $2^{3}$ = 8");
  const html = Array.from(texte.matchAll(/\$([^$]+)\$/g), (m) => katex.renderToString(m[1], { trust: false })).join("");
  assert.match(html, /<mfrac>/);
  assert.match(html, /<msqrt>/);
  assert.match(html, /<msup>/);
});

test("TeX déjà préparé, dates, liens et expressions ambiguës ne sont pas retouchés", () => {
  const source = "$$\\frac{3}{4} = 3/4$$ ; https://example.test/2026/12/19 ; 18/12/2026 ; 2/3/4 ; (x+1)/(x−1)";
  assert.equal(notationScolaire(source), source);
  assert.equal(notationScolaire("−1/2 ; 0,4/2 ; a⁻²"), "$\\frac{-1}{2}$ ; $\\frac{0{,}4}{2}$ ; $a^{-2}$");
});

test("la fiche n'est pas lisible avant sa publication et un corps vide ne suffit pas", () => {
  assert.equal(ficheTuteurLisible({ body: "Texte", publier_le: "2026-12-19T18:01:00Z" }, heure), false);
  assert.equal(ficheTuteurLisible({ body: "Texte", publier_le: "invalide" }, heure), false);
  assert.equal(ficheTuteurLisible({ body: "  ", publier_le: null }, heure), false);
  assert.equal(ficheTuteurLisible({ body: "Tout le cours", publier_le: null }, heure), true);
});

test("le lien reste dans le tuteur et conserve uniquement une conversation valide", () => {
  assert.match(cours, ID_FICHE_TUTEUR);
  assert.equal(urlFicheTuteur(cours), `/eleve/tuteur?lire=${cours}#lecture-cours`);
  assert.equal(urlFicheTuteur(cours, conversation), `/eleve/tuteur?lire=${cours}&c=${conversation}#lecture-cours`);
  assert.equal(urlFicheTuteur(cours, "/parent"), urlFicheTuteur(cours));
});

test("le corps est lu avec les droits de l'élève, pas avec le client du calendrier", () => {
  const source = readFileSync(new URL("../app/eleve/tuteur/fiche-lecture.ts", import.meta.url), "utf8");
  assert.match(source, /supabase\.from\("resources"\)[\s\S]*?\.eq\("id", id\)\.eq\("level_id", classe\)\.eq\("type", "cours"\)\.eq\("published", true\)/);
  assert.match(source, /supabase\.rpc\("bibliotheque_decouverte", \{ p_ressource: id \}\)/);
  assert.doesNotMatch(source, /admin\.from\("resources"\)|\.insert\(|\.update\(/);
});

test("Lire montre le parcours en séances sans retomber sur un résumé bloqué", () => {
  const lecture = readFileSync(new URL("../app/eleve/tuteur/fiche-lecture.ts", import.meta.url), "utf8");
  const page = readFileSync(new URL("../app/eleve/tuteur/page.tsx", import.meta.url), "utf8");
  assert.match(lecture, /if \(!visible\) return null;[\s\S]*agirParcours\(id, "lire"\)/);
  assert.match(lecture, /parcours\.statut === "non_configure" \? \{ mode: "fiche"/);
  assert.match(page, /lecture\.mode === "seances"[\s\S]*<ParcoursSeances/);
});

test("Lire en administration montre les trois séances après contrôle de permission", () => {
  const page = readFileSync(new URL("../app/admin/document/[id]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /await requireAdminPermission\("content:manage"\)[\s\S]*from\("parcours_lecons"\)/);
  assert.match(page, /\[parcours\.seance_1, parcours\.seance_2, parcours\.seance_3\]/);
  assert.doesNotMatch(page, /parcours_lecons_devoirs|correct_index/);
});
