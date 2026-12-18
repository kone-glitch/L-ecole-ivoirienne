import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

test("l’inventaire est en lecture seule et suit les positions, sans compter les titres vides ni les examens", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create table levels(id integer, code text, is_open boolean);
    create table subjects(id integer, slug text);
    create table level_subjects(level_id integer, subject_id integer);
    create table ordre_lecons(level_id integer, subject_id integer, lecon_no integer, position integer);
    create table resources(level_id integer, subject_id integer, lecon_no integer, published boolean, type text, body text, access_tier text, publier_le timestamptz);
    create table quiz(id integer, level_id integer, subject_id integer, lecon_no integer, duree_minutes integer);
    create table quiz_questions(quiz_id integer,published boolean);
    insert into levels values(1,'3EME',true),(2,'TLE_D',false);
    insert into subjects values(1,'maths');
    insert into level_subjects values(1,1),(2,1);
    insert into ordre_lecons values(1,1,10,1),(1,1,2,2),(1,1,3,3),(1,1,12,5);
    insert into resources values
     (1,1,10,false,'cours','Cours rédigé','gratuit',null),
     (1,1,10,false,'cours','  ','premium',null),
     (1,1,2,false,'cours','Cours rédigé','standard','2099-01-01'),
     (1,1,3,false,'exercice','Exercice seul','gratuit',null),
     (1,1,12,true,'cours','Cinquième leçon','gratuit',null);
    insert into quiz values(1,1,1,10,null),(2,1,1,10,60),(3,1,1,2,null);
    insert into quiz_questions values(1,true),(2,true),(3,false);
    begin read only;
  `);
  const { rows } = await db.query<{ rang:number; lecon_no:number | null; cours_rediges:number; gratuit_redige:number; dates_existantes:number; quiz_avec_questions:number }>(
    readFileSync(new URL('../scripts/audit-lancement-scolaire.sql', import.meta.url), 'utf8'));
  assert.deepEqual(rows.map(x=>x.lecon_no),[10,2,3,null]);
  assert.deepEqual(rows.map(x=>Number(x.cours_rediges)),[1,1,0,0]);
  assert.deepEqual(rows.map(x=>Number(x.gratuit_redige)),[1,0,0,0]);
  assert.deepEqual(rows.map(x=>Number(x.dates_existantes)),[0,1,0,0]);
  assert.deepEqual(rows.map(x=>Number(x.quiz_avec_questions)),[1,0,0,0]);
  await db.exec('rollback');
});
