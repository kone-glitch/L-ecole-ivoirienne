import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
// @ts-ignore extension nécessaire à Node
import { groupeClasse, groupesMatieres, lireNumeroLecon, nomLecon, parMatiere, titreLecon } from "../lib/lecons.ts";

test("les leçons et les matières sont présentées dans leur ordre", () => {
  assert.equal(titreLecon(1, "Les nombres complexes"), "Leçon 1 : Les nombres complexes");
  assert.equal(titreLecon(2, "Leçon 2 : Les suites"), "Leçon 2 : Les suites");
  assert.equal(nomLecon(null, "Les suites"), "Leçon : Les suites");
  assert.equal(nomLecon(null, null), null);
  for (const v of ["0", "201", "1.5", "-1", "abc"]) assert.equal(lireNumeroLecon(v), undefined);
  assert.equal(lireNumeroLecon(""), null);
  assert.equal(lireNumeroLecon("200"), 200);
  assert.equal(groupeClasse("Terminale F7"), "Lycée technique");
  assert.equal(groupeClasse("Première H2"), "Lycée artistique");
  assert.equal(groupeClasse("Terminale D"), "Lycée général");
  assert.equal(groupeClasse("Troisième"), "Primaire et collège");
  assert.deepEqual(groupesMatieres(["Mathématiques", "Anglais"], (x: string) => x), [["Langues", ["Anglais"]], ["Autres matières", ["Mathématiques"]]]);
  const l = [{ m: "Maths", n: null }, { m: "Anglais", n: 3 }, { m: "Maths", n: 2 }, { m: "Maths", n: 1 }];
  assert.deepEqual(parMatiere(l, (x: typeof l[number]) => x.m, (x: typeof l[number]) => x.n).map(([m, v]) => [m, v.map((x) => x.n)]),
    [["Anglais", [3]], ["Maths", [1, 2, null]]]);
});

test("la migration complète les séries, conserve les choix existants et prépare les tarifs", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create type public.exam_type as enum ('AUCUN', 'BAC');
      create table levels (id integer generated always as identity primary key, code text unique, name text, cycle text, exam exam_type, is_open boolean, position integer);
      create table subjects (id integer generated always as identity primary key, slug text unique, name text);
      create table level_subjects (level_id integer, subject_id integer, coefficient integer, primary key(level_id, subject_id));
      create table special_agents (subject_id integer primary key, agent_id text);
      create table resources (id integer primary key);
      create table quiz (id integer primary key, duree_minutes integer, lecon text);
      create function quiz_lecon() returns trigger language plpgsql as $$ begin return new; end $$;
      create trigger quiz_lecon before insert or update on quiz for each row execute function quiz_lecon();
      create table profiles (id integer primary key, level_id integer);
      create table chapters (id integer primary key, level_id integer, subject_id integer, title text, position integer, validated_at timestamptz);
      create table seances_cours (id integer primary key, student_id integer, subject_id integer, titre text,
        jour date default current_date, heure time default '08:00');
      create table special_formules (id integer generated always as identity primary key, nom text unique, duree_jours smallint, seances smallint, minutes smallint, questions_jour smallint, avantages text, active boolean default true);
      create table special_tarifs (formule_id integer, parcours text, level_id integer, concours_id integer, specialite_id integer, subject_id integer, prix_xof integer);
      insert into levels (code,name,cycle,exam,is_open,position) values ('TLE_H1','Terminale H1','lycee','BAC',true,81);
      insert into subjects (slug,name) values ('maths','Mathématiques'),('svt','SVT');
      insert into level_subjects values (1,2,4);
      insert into profiles values (1,1),(2,1);
      insert into chapters values (1,1,1,'Les nombres complexes',1,now()),(2,1,1,'Les suites',2,now());
      insert into seances_cours(id,student_id,subject_id,titre) values (1,1,1,'Les nombres complexes');
      insert into seances_cours values (4,2,2,'Troisième sujet','2026-01-03','08:00'),
        (5,2,2,'Premier sujet','2026-01-01','08:00'),(6,2,2,'Premier sujet','2026-01-02','08:00');
    `);
    const sql = readFileSync(new URL("../supabase/migrations/20270122_series_lecons_prix_special.sql", import.meta.url), "utf8");
    await db.exec(sql);
    const lire = async (q: string) => (await db.query<any>(q)).rows;
    const codes = (await lire("select code from levels")).map((x) => x.code);
    for (const code of ["2NDE_T1", "1ERE_F7", "1ERE_G2", "TLE_F7", "TLE_H1", "TLE_H2", "TLE_H3"]) assert.ok(codes.includes(code), code);
    assert.deepEqual(await lire("select coefficient from level_subjects where level_id=1 and subject_id=2"), [{ coefficient: 4 }]);
    assert.equal((await lire("select * from level_subjects where level_id=1")).length, 1);
    const matieres = await lire("select l.code, s.slug from level_subjects ls join levels l on l.id=ls.level_id join subjects s on s.id=ls.subject_id");
    for (const [code, slug] of [["2NDE_T2", "genie-civil"], ["2NDE_T3", "biochimie"], ["TLE_F7", "biochimie"],
      ["1ERE_G2", "comptabilite"], ["1ERE_G1", "informatique"], ["TLE_H2", "musique"]])
      assert.ok(matieres.some((m) => m.code === code && m.slug === slug), `${code} ${slug}`);
    assert.deepEqual(await lire("select nom, prix_xof from special_formules f join special_tarifs t on t.formule_id=f.id order by duree_jours"),
      [{ nom: "Spécial hebdomadaire", prix_xof: 350 }, { nom: "Spécial mensuel", prix_xof: 1000 }]);
    assert.equal((await lire("select numero from seances_cours where id=1"))[0].numero, 1);
    await db.exec("insert into seances_cours(id,student_id,subject_id,titre) values (2,1,1,'Les suites'),(3,1,1,'Les nombres complexes'),(8,1,1,'Cours du 16 décembre')");
    assert.deepEqual((await lire("select numero from seances_cours where id in (1,2,3,8) order by id")).map((x) => x.numero), [1,2,1,null]);
    assert.deepEqual((await lire("select numero from seances_cours where id in (4,5,6) and student_id=2 order by id")).map((x) => x.numero), [2,1,1]);
    await db.exec("insert into seances_cours(id,student_id,subject_id,titre) values (7,1,1,'Titre hors programme')");
    assert.equal((await lire("select numero from seances_cours where id=7"))[0].numero, 3);
    await db.exec("update seances_cours set titre='Cours du 16 décembre' where id=7");
    assert.equal((await lire("select numero from seances_cours where id=7"))[0].numero, null);
    await db.exec("insert into quiz(id,duree_minutes,lecon,lecon_no) values (1,60,'Secret',2),(2,null,'Les suites',2)");
    assert.deepEqual(await lire("select lecon,lecon_no from quiz order by id"), [{ lecon: null, lecon_no: null }, { lecon: "Les suites", lecon_no: 2 }]);
    assert.ok((await lire("select jsonb_array_elements(special_tarifs_classe_apercu()) as tarif"))
      .filter((x) => x.tarif.level_id === 1).length >= 2);
    assert.deepEqual(await lire("select has_function_privilege('anon','public.special_tarifs_classe_apercu()','execute') as public_access, has_function_privilege('service_role','public.special_tarifs_classe_apercu()','execute') as service_access"),
      [{ public_access: false, service_access: true }]);
    await db.exec("insert into special_tarifs select id,'scolaire',1,null,null,2,500 from special_formules where nom='Spécial hebdomadaire'");
    const apercu = (await lire("select jsonb_array_elements(special_tarifs_classe_apercu()) as tarif"))
      .map((x) => x.tarif).find((x) => x.level_id === 1 && x.subject_id === 2 && x.formule === 'Spécial hebdomadaire');
    assert.equal(apercu.prix_xof, 500);
  } finally { await db.close(); }
});
