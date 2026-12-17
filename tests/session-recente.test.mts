import assert from "node:assert/strict";
import test from "node:test";
import { sessionDeRecuperation, sessionParMotDePasse } from "../lib/session-recente.ts";

const MAINTENANT = 1_800_000_000_000;
const s = MAINTENANT / 1000;
const jeton = (contenu: unknown) => `x.${Buffer.from(JSON.stringify(contenu)).toString("base64url")}.y`;
const verdict = (amr: unknown) => sessionDeRecuperation(jeton({ amr }), MAINTENANT);

test("un lien ou un code récent autorise le nouveau mot de passe", () => {
  assert.equal(verdict([{ method: "recovery", timestamp: s - 60 }]), true);
  assert.equal(verdict([{ method: "otp", timestamp: s - 60 }]), true);
});

test("une session ouverte par mot de passe est refusée", () => {
  assert.equal(verdict([{ method: "password", timestamp: s - 60 }]), false);
  assert.equal(verdict([{ method: "otp", timestamp: s - 60 }, { method: "password", timestamp: s - 60 }]), false);
  assert.equal(verdict([{ method: "totp", timestamp: s - 60 }]), false);
});

test("une récupération ancienne, absente ou illisible est refusée", () => {
  assert.equal(verdict([{ method: "recovery", timestamp: s - 3700 }]), false);
  assert.equal(verdict([]), false);
  assert.equal(verdict(undefined), false);
  assert.equal(sessionDeRecuperation(null, MAINTENANT), false);
  assert.equal(sessionDeRecuperation("abc", MAINTENANT), false);
});

test("la session administrateur exige une authentification par mot de passe", () => {
  assert.equal(sessionParMotDePasse(jeton({ amr: [{ method: "password" }, { method: "totp" }] })), true);
  for (const amr of [undefined, [], [{ method: "otp" }], [{ method: "recovery" }],
    [{ method: "password" }, { method: "recovery" }]]) {
    assert.equal(sessionParMotDePasse(jeton({ amr })), false);
  }
  assert.equal(sessionParMotDePasse("illisible"), false);
});
