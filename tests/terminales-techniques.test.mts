import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const lire = (f: string) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8");
const TECHNIQUES = ["economie", "droit", "comptabilite", "secretariat", "informatique", "dessin-technique", "construction-mecanique", "electronique", "electrotechnique", "genie-civil"];
const SERIES = ["B", "E", "F1", "F2", "F3", "F4", "G1", "G2"];

test("les Terminales techniques ont les matières de leur Première, sans rien perdre", async () => {
  const db = new PGlite();
  await db.exec(`create table levels (id int generated always as identity primary key, code text unique);
    create table subjects (id int generated always as identity primary key, slug text unique);
    create table level_subjects (level_id int, subject_id int, coefficient int, primary key (level_id, subject_id));
    insert into levels (code) select p || s from unnest(array['1ERE_','TLE_']) p, unnest(array[${[...SERIES, "G3", "D"].map((s) => `'${s}'`)}]) s;
    insert into subjects (slug) values ('svt'), ${TECHNIQUES.map((s) => `('${s}')`)};
    insert into level_subjects select l.id, s.id, 4 from levels l, subjects s where l.code like 'TLE%' and s.slug = 'svt';
    insert into level_subjects select l.id, s.id, 5 from levels l, subjects s where l.code = 'TLE_G2' and s.slug = 'droit';`);
  // Même règle que celle déjà appliquée aux Premières.
  const regles = /select l\.id, s\.id, 1 from \(values\s+([\s\S]*?)\) x\(series, slug\)/.exec(lire("20270122_series_lecons_prix_special.sql"))![1];
  await db.exec(`insert into level_subjects select l.id, s.id, 1 from (values ${regles}) x(series, slug) join levels l on l.code ~ x.series and l.code like '1ERE%' join subjects s on s.slug = x.slug`);
  const sql = lire("20270124_matieres_terminales_techniques.sql");
  await db.exec(sql);
  await db.exec(sql); // une deuxième exécution ne change rien
  const de = async (code: string) => (await db.query<{ slug: string }>("select s.slug from level_subjects x join levels l on l.id=x.level_id join subjects s on s.id=x.subject_id where l.code=$1 and s.slug<>'svt' order by 1", [code])).rows.map((r) => r.slug);
  for (const s of SERIES) {
    assert.ok((await de(`TLE_${s}`)).length, s);
    assert.deepEqual(await de(`TLE_${s}`), await de(`1ERE_${s}`), s);
  }
  assert.deepEqual(await de("TLE_G3"), await de("TLE_G2"));
  assert.deepEqual(await de("TLE_D"), []);
  assert.deepEqual((await db.query("select count(*)::int n from level_subjects where coefficient = 4")).rows, [{ n: 10 }]);
  assert.deepEqual((await db.query("select count(*)::int n from level_subjects where coefficient = 5")).rows, [{ n: 1 }]);
});
