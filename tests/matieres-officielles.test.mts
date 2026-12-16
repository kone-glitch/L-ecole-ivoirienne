// Matières par classe : circulaire n° 0311 du 1er septembre 2025. Base en mémoire.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const sql = (d: string) => readFileSync(new URL(`../supabase/${d}/20270202_matieres_officielles.sql`, import.meta.url), "utf8");
const SLUGS = ["allemand", "anglais", "edhc", "espagnol", "francais", "hg", "maths", "pc", "philo", "svt"];

test("chaque série garde ses matières officielles, sans perdre une leçon", async () => {
  const db = new PGlite();
  await db.exec(`create table levels (id int generated always as identity primary key, code text unique, cycle text);
    create table subjects (id int generated always as identity primary key, slug text unique);
    create table level_subjects (level_id int, subject_id int, coefficient int, primary key (level_id, subject_id));
    create table resources (level_id int, subject_id int, lecon_no int, published boolean, publier_le timestamptz);
    insert into levels (code, cycle) select c, case when c = '3EME' then 'college' else 'lycee' end
      from unnest(array['3EME','2NDE_C','1ERE_D','TLE_A1','TLE_A2','TLE_C','TLE_D','TLE_E','TLE_G1','TLE_F7']) c;
    insert into subjects (slug) values ${SLUGS.map((s) => `('${s}')`)};
    insert into level_subjects select l.id, s.id, 1 from levels l, subjects s;
    insert into resources select l.id, s.id, 1, l.code = 'TLE_C' and s.slug = 'allemand', null from levels l, subjects s where s.slug in ('allemand', 'maths') and l.code in ('TLE_C', 'TLE_D', 'TLE_A2');`);
  const de = async (c: string) => (await db.query<any>("select s.slug from level_subjects x join levels l on l.id=x.level_id join subjects s on s.id=x.subject_id where l.code=$1 order by 1", [c])).rows.map((r) => r.slug);
  const ecran = async () => (await db.query<any>("select l.code || ':' || s.slug k from jsonb_to_recordset(lecons_etat()) e(level_id int, subject_id int) join levels l on l.id=level_id join subjects s on s.id=subject_id order by 1")).rows.map((r) => r.k);
  const sans = (...x: string[]) => SLUGS.filter((s) => !x.includes(s));
  await db.exec(sql("migrations"));
  await db.exec(sql("migrations")); // une deuxième exécution ne change rien
  assert.deepEqual(await de("3EME"), SLUGS);
  assert.deepEqual(await de("2NDE_C"), sans("edhc"));
  for (const c of ["1ERE_D", "TLE_C", "TLE_D", "TLE_F7"]) assert.deepEqual(await de(c), sans("edhc", "allemand", "espagnol"), c);
  for (const c of ["TLE_A1", "TLE_A2"]) assert.deepEqual(await de(c), sans("edhc", "pc"), c);
  assert.deepEqual(await de("TLE_E"), sans("edhc", "allemand", "espagnol", "svt"));
  assert.deepEqual(await de("TLE_G1"), sans("edhc", "svt"));
  // Une leçon publiée hors liste reste visible, pour pouvoir la retirer.
  assert.deepEqual(await ecran(), ["TLE_A2:allemand", "TLE_A2:maths", "TLE_C:allemand", "TLE_C:maths", "TLE_D:maths"]);
  assert.deepEqual((await db.query("select count(*)::int n from resources")).rows, [{ n: 6 }]);
  await db.exec(sql("rollback"));
  assert.deepEqual(await de("TLE_D"), SLUGS);
  assert.equal((await ecran()).length, 6);
});
