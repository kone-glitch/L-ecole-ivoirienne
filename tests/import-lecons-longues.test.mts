import { test } from "node:test";
import assert from "node:assert/strict";
import { CONTENU_LECON_MAX, lireCours, lireFichierLecons } from "../lib/ia/cours-clair.ts";

const niveaux = [{ id: 10, code: "TLE_D" }];
const matieres = [{ id: 1, slug: "maths" }];
const fichier = (contenu: string, offre = "standard", numero = 3) => JSON.stringify([{
  id: "limites-et-continuite-standard-test", classes: ["TLE_D"], matiere: "maths",
  titre: "Limites et continuité", numero, offre, source: "Test fictif", contenu,
}]);

test("importe une seule leçon longue, conserve les trois séances et la dernière formule", () => {
  const texte = [1, 2, 3].map(n => "## Séance " + n + "\n\n" + "Méthode. ".repeat(1150).trimEnd()).join("\n\n")
    + "\n\n$$\n\\lim_{x\\to2} (x+2)=4\n$$";
  assert.ok(texte.length > 30000);
  const r = lireFichierLecons(fichier(texte), niveaux, matieres);
  assert.ok(r.ok);
  assert.equal(r.lecons.length, 1);
  assert.equal(r.lecons[0].numero, 3);
  assert.equal(r.lecons[0].offre, "standard");
  assert.deepEqual(r.lecons[0].level_ids, [10]);
  assert.equal(r.lecons[0].subject_id, 1);
  assert.equal(r.lecons[0].contenu, texte);
});

test("l'import accepte la limite, rejette le dépassement et ne tronque rien", () => {
  assert.ok(lireFichierLecons(fichier("a".repeat(CONTENU_LECON_MAX)), niveaux, matieres).ok);
  assert.equal(lireFichierLecons(fichier("a".repeat(CONTENU_LECON_MAX + 1)), niveaux, matieres).ok, false);
});

test("l'import des connaissances du tuteur garde son plafond de 5 000 caractères", () => {
  const spec = fichier("a".repeat(5001), "gratuit");
  for (const origine of ["fichier", "clair"] as const) {
    assert.equal(lireCours(spec, origine, niveaux, matieres).ok, false);
  }
});
