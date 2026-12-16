// Tests locaux : base en mémoire, quiz fictifs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
// @ts-ignore extension requise par Node
import { citeLecon } from "../lib/quiz.ts";

test("un titre ou un communiqué d’examen ne cite pas de leçon", () => {
  for (const texte of [
    "Examen blanc : leçon 1 à 3",
    "Leçons 2 et 4",
    "LECONS 2 ET 4",
    "lecon n° 5",
    "Leçon1",
    "Leçons n°1, 2 et 3",
    "Leçons : 1, 2, 3",
    "L’examen porte sur les leçons de 1 à 5.",
    "Révisez vos leçons : 1 à 3.",
    "Examen de maths, chapitre 3",
    "Chapitres II et III",
    "chap. 4",
    "Chapitre deux",
    "Révisez la première leçon",
    "Les 3 premières leçons sont au programme.",
    "Le 2e chapitre",
    "Leçon : Théorème de Thalès",
    "Bonjour,\nl’examen porte sur la leçon sur Thalès.",
    "Leçon 2",
  ])
    assert.equal(citeLecon(texte), true, texte);

  for (const texte of [
    "Examen blanc n° 1",
    "Examen blanc 2 : mathématiques",
    "Giga examen de 3e",
    "BEPC blanc 2027, 2e session",
    "Apprenez bien vos leçons. 3 heures d’épreuve.",
    "Apprenez vos leçons : l’examen approche !",
    "Relisez vos leçons : 10 questions vous attendent.",
    "Relisez vos leçons 2 heures par jour.",
    "Relisez vos leçons trois fois.",
    "Toutes les leçons du trimestre sont à revoir.",
    "Retrouvez vos leçons sur le site.",
    "Partie 1 : 10 points. Exercice 2 : 5 points.",
    "Prenez un échappatoire, pas 3.",
    "",
  ])
    assert.equal(citeLecon(texte), false, texte);
});

test("la base garde la leçon d’un quiz et efface celle d’un examen", async () => {
  const db = new PGlite();
  const lire = async (q: string, p: unknown[] = []) => (await db.query<any>(q, p)).rows;
  // Seulement la partie « Leçon » du socle, telle qu'elle est écrite dans la migration.
  const socle = readFileSync(new URL("../supabase/migrations/20270121_suivi_emploi_du_temps.sql", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const partie = socle.slice(socle.indexOf("-- 1. Leçon\n"), socle.indexOf("-- 2. Bilan"));
  assert.match(partie, /create trigger quiz_lecon/);
  await db.exec("create table quiz (id int primary key, title text, duree_minutes int);");
  await db.exec(partie);

  const lecon = async (id: number) => (await lire("select lecon from quiz where id = $1", [id]))[0].lecon;
  await db.exec("insert into quiz values (1, 'Quiz', null, 'Leçon 3'), (2, 'Examen', 60, 'Leçons 1 à 3')");
  assert.equal(await lecon(1), "Leçon 3");
  assert.equal(await lecon(2), null);

  await db.exec("update quiz set lecon = 'Leçon 4' where id in (1, 2)");
  assert.equal(await lecon(1), "Leçon 4");
  assert.equal(await lecon(2), null);

  // Un quiz transformé en examen perd sa leçon, et ne la retrouve pas ensuite.
  await db.exec("update quiz set duree_minutes = 45 where id = 1");
  assert.equal(await lecon(1), null);
  await db.exec("update quiz set duree_minutes = null where id = 1");
  assert.equal(await lecon(1), null);

  await assert.rejects(lire("update quiz set lecon = '' where id = 1"));
  await assert.rejects(lire("update quiz set lecon = $1 where id = 1", ["a".repeat(121)]));
  await lire("update quiz set lecon = $1 where id = 1", ["a".repeat(120)]);
  await db.close();
});
