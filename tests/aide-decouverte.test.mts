import test from "node:test";
import assert from "node:assert/strict";
import { aUneNotionDecouverte, reponseDecouverte } from "../lib/ia/aide-decouverte.ts";

const FR3 = "d18ed2b9-232f-4b99-b514-fbcfc528413f";
const FRA = "e071998c-1bfd-4208-8dd7-c9f3a9e4ee81";
const AL = "b941dcef-20c9-44f1-807b-4667f6c8b33a";
const AN = "60f5efd1-5d80-4228-ad85-2ee8cf2aa7c1";
const F1 = "6e45e199-a778-4cf0-bdb4-cc4f67870c61";
const E = "8731fa29-6b95-47e5-949c-c94a8eb84312";
const G1 = "920eadf0-fa1a-4f25-ac92-f1640e20c67f";
const G2 = "5003276f-37b1-4fd2-a68d-93d7c1c9a942";
const H = "d683d18b-dcc0-4374-89de-b1286a72596e";

test("neuf explications relues accompagnent une fiche accessible de la classe", () => {
  const essais = [
    ["C’est quoi la subordination ?", FR3, "parce que"], ["Explique la focalisation", FRA, "Aïcha"],
    ["Explique le datif", AL, "Cousin"], ["Quelle différence entre used to et be used to ?", AN, "taking the bus"],
    ["Comment comprendre les limites ?", F1, "x+2"], ["Explique le conjugué d’un complexe", E, "13"],
    ["Comment calculer le discriminant ?", G1, "Delta"], ["Comment comprendre l’escompte ?", G2, "50"],
    ["Aide-moi à résumer un texte argumentatif", H, "thèse"],
  ];
  for (const [question,id,mot] of essais) {
    const r = reponseDecouverte(question, [id]);
    assert.equal(r?.id,id,question);
    assert.ok(r?.texte.includes(mot),question);
    assert.ok(r.texte.length <= 800,question);
  }
});
test("la fiche doit faire partie de la découverte autorisée du compte", () => {
  assert.equal(reponseDecouverte("C’est quoi la focalisation ?", []), null);
  assert.equal(reponseDecouverte("C’est quoi la focalisation ?", [FR3]), null);
  assert.equal(reponseDecouverte("Explique les limites", ["00000000-0000-0000-0000-000000000000"]), null);
});
test("les sujets hors périmètre et les corrigés n'appellent pas l'aide locale", () => {
  const ids=[FR3,FRA,F1,G1];
  for(const q of ["Quelle est la bonne réponse au quiz sur les limites ?", "Montre le corrigé des phrases complexes",
    "Quelle est la limite de mon quota de tokens ?", "Aide-moi à choisir un abonnement", "Salut, tu vas bien ?", "Redonne le mot de passe",
    "Explique les limites et aussi le discriminant"]) assert.equal(reponseDecouverte(q,ids),null,q);
  assert.equal(aUneNotionDecouverte("a".repeat(221)+" explique les limites"),false);
});
test("la réponse ne recopie pas la question ou un détail personnel saisi", () => {
  const r=reponseDecouverte("Explique les limites, signature NOM-TÉMOIN", [F1]);
  assert.ok(r);
  assert.equal(r.texte.includes("NOM-TÉMOIN"),false);
});
