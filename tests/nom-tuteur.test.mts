import assert from "node:assert/strict";
import test from "node:test";
import { nettoyer, REGLES_FORMAT, REGLES_PEDAGOGIE } from "../lib/gemini.ts";
import { nomTuteur } from "../lib/nom-tuteur.ts";
import { enDocument } from "../lib/document-word.ts";

test("nom du tuteur : celui de l'agent, Athéna par défaut", () => {
  assert.deepEqual([null, undefined, "athena", "newton", "inconnu"].map(nomTuteur), ["Athéna", "Athéna", "Athéna", "Newton", "Athéna"]);
});

test("réponse : le gras, les titres et les formules restent lisibles", () => {
  assert.equal(nettoyer("### Méthode\nLe **delta** vaut $b^2 - 4*a*c$."), "## Méthode\nLe **delta** vaut $b^2 - 4*a*c$.");
  assert.equal(nettoyer("2*3*4 et *doucement*"), "2*3*4 et doucement");
  assert.equal(nettoyer("* un\n* deux"), "- un\n- deux");
  assert.ok(!/Mets? .*astérisque/.test(REGLES_FORMAT) && REGLES_PEDAGOGIE.includes("question courte"));
});

test("document Word : pas d'étoiles ni de dièses visibles", () => {
  const html = enDocument("T", "## Réponse\n\nVoici :\n## Méthode\nLe **delta** & la suite", { eleve: "E", date: "D", site: "S", logo: "L" });
  assert.ok(html.includes("<h3>Méthode</h3>") && html.includes("<b>delta</b> &amp; la suite") && !html.includes("**") && !html.includes("##"));
});
