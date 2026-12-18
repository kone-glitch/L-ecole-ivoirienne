import test from "node:test";
import assert from "node:assert/strict";
import { aliasFilleul, etatInvitation } from "../lib/parrainage-affichage.ts";

test("inscription gratuite, paiement confirmé sans montant provisoire, puis commission disponible", () => {
  const t = Date.parse("2026-12-18T18:00:00Z");
  assert.deepEqual(etatInvitation(undefined,t), {libelle:"Inscrit gratuitement",classe:"is-inscrit",montant:null});
  const c = {status:"valid",amount_xof:200,available_at:"2026-12-19T18:00:00Z"};
  assert.deepEqual(etatInvitation(c,t),{libelle:"Paiement confirmé",classe:"is-disponible",montant:null});
  assert.equal(etatInvitation(c,t+86_400_000).montant,200);
  assert.equal(etatInvitation({...c,status:"cancelled"}, t+86_400_000).montant,null);
});
test("le libellé du filleul est pseudonymisé et stable pour son parrain", () => {
  assert.match(aliasFilleul("parrain","identifiant-secret"),/^Filleul [0-9A-F]{6}$/);
  assert.notEqual(aliasFilleul("parrain","identifiant-secret"),aliasFilleul("ailleurs","identifiant-secret"));
});
