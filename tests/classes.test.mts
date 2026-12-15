// Classes administrables : base Postgres en mémoire, données fictives. Lancer avec : npm test
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const SQL = readFileSync(new URL("../supabase/migrations/20270105_classes_administrables.sql", import.meta.url), "utf8");
const ID = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
let db: PGlite;
const lire = async (sql: string, p: unknown[] = []) => (await db.query<any>(sql, p)).rows;
const valeur = async (sql: string, p: unknown[] = []) => Object.values((await lire(sql, p))[0])[0];

beforeEach(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create type exam_type as enum ('CEPE', 'BEPC', 'BAC', 'AUCUN');
    create type user_role as enum ('student', 'parent', 'admin');
    create table levels (id int generated always as identity primary key, code text not null, name text not null, cycle text not null, exam exam_type not null default 'AUCUN');
    create table subjects (id int primary key, slug text not null, name text not null);
    create table level_subjects (level_id int references levels(id), subject_id int references subjects(id), coefficient numeric not null default 1, primary key (level_id, subject_id));
    create table profiles (id uuid primary key, role user_role not null, level_id int references levels(id), full_name text);
    create table ai_knowledge (level_id int, active boolean); create table resources (level_id int, published boolean);
    insert into levels (code, name, cycle, exam) values ('5EME', 'Cinquième', 'college', 'AUCUN'), ('4EME', 'Quatrième', 'college', 'AUCUN'),
      ('3EME', 'Troisième', 'college', 'BEPC'), ('1ERE', 'Première', 'lycee', 'AUCUN'), ('TLE_D', 'Terminale D', 'lycee', 'BAC');
    insert into subjects values (1, 'maths', 'Mathématiques'), (2, 'svt', 'SVT');
    insert into profiles values ('${ID(1)}', 'student', 2, 'Élève fictif');
    alter default privileges grant execute on functions to anon, authenticated, service_role;
    grant all on all tables in schema public to anon, authenticated, service_role;
  `);
  await db.exec(SQL);
});

test("classes : rien ne change pour les classes actuelles, rien ne s'ouvre seul", async () => {
  assert.deepEqual((await lire("select code from levels where is_open order by position")).map((l) => l.code), ["3EME", "TLE_D"]);
  await db.exec(SQL); // relancer la migration ne rouvre ni ne ferme rien
  await db.exec("update levels set is_open = false where code = '3EME'");
  await db.exec(SQL);
  assert.deepEqual((await lire("select code from levels where is_open")).map((l) => l.code), ["TLE_D"]);
});

test("classes : inscription refusée dans une classe fermée, élèves existants conservés", async () => {
  const inscrire = (n: number, role: string, niveau: number | null) =>
    db.query("insert into profiles values ($1, $2, $3, 'Fictif')", [ID(n), role, niveau]);
  await assert.rejects(inscrire(2, "student", 2), /level_closed/);
  await inscrire(2, "student", 3);
  await inscrire(3, "parent", null);
  await assert.rejects(db.query("update profiles set level_id = 4 where id = $1", [ID(2)]), /level_closed/);
  await db.query("update profiles set full_name = 'Nouveau nom', level_id = 2 where id = $1", [ID(1)]);
  await db.exec("update levels set is_open = true where code = '4EME'");
  await inscrire(4, "student", 2);
});

test("classes : séries ajoutées fermées, cohérentes et sans doublon", async () => {
  await db.exec("set role service_role");
  const ajouter = (a: string, s: string | null) => valeur("select admin_add_series($1, $2)", [a, s]);
  assert.equal(await ajouter("1ERE", " d "), "ok");
  assert.equal(await ajouter("1ERE", "D"), "existe");
  assert.equal(await ajouter("TLE", "D"), "existe");
  for (const [a, s] of [["5EME", "A"], ["1ERE", ""], ["1ERE", "D; drop"], ["1ERE", null], ["XX", "A"]] as const)
    assert.equal(await ajouter(a, s), "invalide");
  assert.deepEqual(await lire("select code, name, cycle, exam::text, is_open, position from levels where code = '1ERE_D'"),
    [{ code: "1ERE_D", name: "Première D", cycle: "lycee", exam: "AUCUN", is_open: false, position: 70 }]);
  assert.equal(await ajouter("TLE", "F2"), "ok");
  assert.equal(await valeur("select exam::text from levels where code = 'TLE_F2'"), "BAC");
});

test("classes : matières ajoutées et attribuées", async () => {
  await db.exec("set role service_role");
  assert.equal(await valeur("select admin_add_subject('Allemand', 'allemand')"), "ok");
  assert.equal(await valeur("select admin_add_subject('allemand', 'autre')"), "existe");
  assert.equal(await valeur("select admin_add_subject('X', 'x')"), "invalide");
  const regler = (m: number[]) => valeur("select admin_set_level_subjects(3, $1)", [m]);
  assert.equal(await regler([1, 2, 2]), "ok");
  await db.exec("update level_subjects set coefficient = 4 where subject_id = 1");
  assert.equal(await regler([1, 99]), "invalide");
  assert.equal(await regler([1, 3]), "ok");
  assert.deepEqual(await lire("select subject_id s, coefficient::int c from level_subjects order by 1"), [{ s: 1, c: 4 }, { s: 3, c: 1 }]);
  assert.equal(await regler([]), "ok");
  const vue = (await valeur("select admin_levels_overview()")) as any[];
  assert.deepEqual(vue.map((l) => l.code), ["5EME", "4EME", "3EME", "1ERE", "TLE_D"]);
  assert.equal(vue[1].eleves, 1);
});

test("classes : aucun navigateur ne peut les modifier", async () => {
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    await db.query("select id, name from levels where is_open");
    for (const q of ["update levels set is_open = true", "insert into subjects values (9, 'x', 'x')", "delete from level_subjects",
      "select admin_add_series('1ERE', 'C')", "select admin_add_subject('Xx', 'xx')", "select admin_set_level_subjects(1, '{}')", "select admin_levels_overview()"])
      await assert.rejects(db.query(q), /permission denied/, q);
    await db.exec("reset role");
  }
});
