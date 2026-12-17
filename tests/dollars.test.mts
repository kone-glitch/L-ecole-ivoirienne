import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { dollarsSaisis, enDollars, enFcfa, lireTaux, versFcfa } from "../lib/dollars.ts";

const xml = "<Cube time='2026-12-16'><Cube currency='USD' rate='1.0704'/><Cube currency='JPY' rate='160'/></Cube>";
const texte = (s: string) => s.replace(/\s/g, " ");

test("dollars : le taux vient de la parité fixe et du cours du jour", () => {
  const taux = lireTaux(xml)!;
  assert.equal(taux.jour, "2026-12-16");
  assert.equal(Math.round(taux.fcfa), 613);
  assert.equal(texte(enDollars(6130, taux)), "10,00 $");
  assert.equal(texte(enDollars(6130, null)), "6 130 FCFA");
  for (const faux of ["", "<html>", xml.replace("1.0704", "0"), xml.replace("1.0704", "99")]) assert.equal(lireTaux(faux), null);
});

test("dollars : un prix saisi devient un montant accepté en FCFA", () => {
  assert.equal(versFcfa("1", 613, 5), 615);
  assert.equal(versFcfa("2,50", 613, 5), 1535);
  for (const faux of ["", " ", "abc", "-3"]) assert.equal(versFcfa(faux, 613, 5), null);
  // Arrondi d'affichage : c'est pourquoi un champ inchangé renvoie le prix d'origine.
  assert.notEqual(versFcfa(dollarsSaisis(1234, 613), 613, 1), 1234);
  assert.match(readFileSync(new URL("../app/admin/ChampMontant.tsx", import.meta.url), "utf8"), /saisie === depart \? xof :/);
  assert.equal(texte(enFcfa(1535)), "1 535 FCFA");
});

test("dollars : réservés à l'administrateur principal", () => {
  const lire = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  for (const f of ["page", "statistiques/page"]) assert.match(lire(`app/admin/${f}.tsx`), /isPrincipal \? await tauxDuJour\(\) : null/);
  for (const f of ["paiements", "parrainage", "special", "offres"]) assert.match(lire(`app/admin/${f}/page.tsx`), /await requirePrincipalAdmin\(\);\r?\n  const taux\w* = await tauxDuJour/);
});

test("utilisateurs : aucune activation manuelle non vérifiée", () => {
  const page = readFileSync(new URL("../app/admin/utilisateurs/page.tsx", import.meta.url), "utf8");
  const actions = readFileSync(new URL("../app/admin/utilisateurs/actions.ts", import.meta.url), "utf8");
  assert.doesNotMatch(page + actions, /activerManuellement/);
});
