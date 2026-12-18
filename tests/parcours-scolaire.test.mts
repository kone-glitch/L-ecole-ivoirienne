import assert from "node:assert/strict";
import { test } from "node:test";
import { parcoursDeClasse } from "../lib/parcours-scolaire.ts";

test("la 3e voit seulement le parcours BEPC", () => {
  assert.equal(parcoursDeClasse({ code: "3EME", exam: "BEPC" }), "bepc");
});

test("les terminales ont uniquement leur parcours BAC", () => {
  for (const code of ["TLE", "TLE_A1", "TLE_C", "TLE_D", "TLE_F7", "TLE_H3"]) {
    assert.equal(parcoursDeClasse({ code, exam: "BAC" }), "bac");
  }
});

test("les autres classes ou métadonnées incohérentes n’affichent aucune carte d’examen hors niveau", () => {
  for (const niveau of [null, undefined, { code: "4EME", exam: "AUCUN" }, { code: "1ERE_D", exam: "BAC" },
    { code: "3EME", exam: "BAC" }, { code: "TLE_F7", exam: "BEPC" }]) {
    assert.equal(parcoursDeClasse(niveau), null);
  }
});
