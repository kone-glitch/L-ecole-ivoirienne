import assert from "node:assert/strict";
import test from "node:test";
import { avatarTuteur, initialesTuteur, TUTEUR_AVATAR_KEYS } from "../lib/tuteurs.ts";

test("les avatars de tuteurs sont locaux et dans la liste blanche", () => {
  assert.ok(TUTEUR_AVATAR_KEYS.length >= 6);
  assert.equal(avatarTuteur("teacher-green"), "/avatars/tuteurs/teacher-green.svg");
  assert.equal(avatarTuteur("https://exemple.test/avatar.png"), null);
  assert.equal(avatarTuteur(null), null);
});

test("les initiales restent disponibles sans image", () => {
  assert.equal(initialesTuteur("ATHENA"), "AT");
  assert.equal(initialesTuteur("L'École Ivoirienne"), "LI");
  assert.equal(initialesTuteur(""), "T");
});


