import { test } from "node:test";
import assert from "node:assert/strict";
import { lireCode, verifierParrainageInscription } from "../lib/parrainage-inscription.ts";

const base = {
  telephone: "0700000000",
  chercherParrain: async (code: string) => code === "ABC123" ? { id: "parrain", actif: true } : null,
  chercherTelephone: async () => "0500000000",
};

test("le code saisi prime sur le cookie et accepte les minuscules", async () => {
  assert.equal(lireCode(" abc123 "), "ABC123");
  assert.deepEqual(await verifierParrainageInscription({ ...base, saisie: " abc123 ", cookie: "AUTRE" }),
    { ok: true, id: "parrain" });
  assert.deepEqual(await verifierParrainageInscription({ ...base, cookie: "ABC123" }),
    { ok: true, id: "parrain" });
});

test("une invitation invalide ou inactive ne crée pas de rattachement", async () => {
  assert.deepEqual(await verifierParrainageInscription(base), { ok: true, id: null });
  assert.equal((await verifierParrainageInscription({ ...base, saisie: "!" })).ok, false);
  const absent = await verifierParrainageInscription({ ...base, cookie: "INCONNU" });
  assert.equal(absent.ok, false);
  assert.equal(!absent.ok && absent.effacerCookie, true);
  const inactif = await verifierParrainageInscription({
    ...base, saisie: "ABC123", chercherParrain: async () => ({ id: "parrain", actif: false }),
  });
  assert.equal(inactif.ok, false);
});

test("un auto-parrainage et une panne de vérification sont refusés", async () => {
  const soi = await verifierParrainageInscription({
    ...base, saisie: "ABC123", chercherTelephone: async () => "+225 07 00 00 00 00",
  });
  assert.equal(soi.ok, false);
  const panne = await verifierParrainageInscription({
    ...base, cookie: "ABC123", chercherParrain: async () => { throw new Error("indisponible"); },
  });
  assert.equal(panne.ok, false);
  assert.equal(!panne.ok && panne.effacerCookie, undefined);
});
