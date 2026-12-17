import assert from "node:assert/strict";
import test from "node:test";
import {
  TERMINALE_D_PROGRAMME,
  estTerminaleD,
  ordreMatiereTerminaleD,
  progressionTerminaleD,
  trierGroupesTerminaleD,
} from "../lib/programme-terminale-d.ts";

test("la progression Terminale D conserve les volumes fournis", () => {
  assert.equal(TERMINALE_D_PROGRAMME["Mathématiques"].length, 12);
  assert.equal(TERMINALE_D_PROGRAMME["Physique-Chimie"].length, 6);
  assert.equal(TERMINALE_D_PROGRAMME.SVT.length, 21);
  assert.equal(TERMINALE_D_PROGRAMME.Anglais.length, 7);
  assert.equal(TERMINALE_D_PROGRAMME["Mathématiques"][0], "Limites et continuité");
  assert.equal(TERMINALE_D_PROGRAMME["Mathématiques"][11], "Équations différentielles");
});

test("les matières Terminale D sont triées dans l'ordre demandé", () => {
  const groupes: [string, number[]][] = [["Anglais", []], ["SVT", []], ["Mathématiques", []], ["Français", []]];
  assert.deepEqual(trierGroupesTerminaleD(groupes).map(([nom]) => nom), ["Mathématiques", "SVT", "Français", "Anglais"]);
  assert.ok(ordreMatiereTerminaleD("Histoire-Géographie") < ordreMatiereTerminaleD("Anglais"));
});

test("la progression ne contourne pas le registre de la base", () => {
  assert.equal(estTerminaleD("Terminale D"), true);
  assert.equal(estTerminaleD("Terminale C"), false);
  assert.equal(progressionTerminaleD("Histoire-Géographie")?.length, 13);
});


