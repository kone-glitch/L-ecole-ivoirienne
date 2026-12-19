import test from "node:test";
import assert from "node:assert/strict";
import {nomLeconClassee} from "../lib/lecons.ts";
test("le numéro officiel est calculé avec les leçons qui n'ont pas encore de quiz",()=>{
  const ordre = {3:1, 1:2, 2:3, 5:4, 6:5};
  assert.equal(nomLeconClassee(ordre,3,"Limites et continuité"),"Leçon 1 : Limites et continuité");
  assert.equal(nomLeconClassee(ordre,5,"Primitives"),"Leçon 4 : Primitives");
});
