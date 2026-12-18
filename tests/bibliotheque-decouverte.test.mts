import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("découverte : uniquement le texte d'une leçon publiée par matière, trois matières de sa propre classe", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('essai.moi', true), '')::uuid $$;
    create type access_tier as enum ('gratuit', 'standard', 'premium');
    create table profiles(id uuid primary key, role text, level_id integer, tier access_tier);
    create function current_tier(p_user uuid) returns access_tier language sql stable security definer
      as $$ select p.tier from public.profiles p where id = p_user $$;
    create table levels(id integer primary key, code text);
    create table subjects(id integer primary key, slug text, name text);
    create table level_subjects(level_id integer, subject_id integer, primary key(level_id, subject_id));
    create table resources(id uuid primary key, level_id integer, subject_id integer, title text, type text,
      published boolean, publier_le timestamptz, access_tier access_tier, lecon_no integer, body text, file_path text);
    insert into profiles values ('${id(1)}','student',11,'gratuit'), ('${id(2)}','parent',11,'gratuit'),
      ('${id(3)}','student',11,'standard'), ('${id(4)}','student',12,'gratuit'),
      ('${id(5)}','student',null,'gratuit');
    insert into levels values (11,'TLE_A1'), (12,'TLE_A2');
    insert into subjects values (1,'francais','Français'), (2,'maths','Mathématiques'), (3,'anglais','Anglais'),
      (8,'allemand','Allemand'), (9,'autre','Autre');
    insert into level_subjects values (11,1),(11,2),(11,3),(11,8),(12,8);
    insert into resources values
      ('${id(10)}',11,8,'Kontakte · L’essentiel','cours',true,null,'gratuit',9,'Cours de découverte','fichier-prive.pdf'),
      ('${id(11)}',11,8,'Ancien cours','cours',true,null,'gratuit',1,'Corps exclu',null),
      ('${id(12)}',11,8,'Kontakte Standard','cours',true,null,'standard',9,'Corps Standard',null),
      ('${id(13)}',11,8,'Kontakte Premium','cours',true,null,'premium',9,'Corps Premium',null),
      ('${id(14)}',11,1,'Exercice','exercice',true,null,'gratuit',1,'Corps exercice',null),
      ('${id(15)}',11,1,'Brouillon','cours',false,null,'gratuit',1,'Corps brouillon',null),
      ('${id(16)}',11,1,'À ouvrir','cours',false,'2099-01-01','gratuit',1,'Corps avant ouverture',null),
      ('${id(17)}',11,1,'Pièce jointe sans texte','cours',true,null,'gratuit',1,E' \\n \\t','fichier-prive.pdf'),
      ('${id(18)}',11,1,'Leçon de français','cours',true,null,'gratuit',2,'Corps français',null),
      ('${id(19)}',11,2,'Leçon de maths','cours',true,null,'gratuit',1,'Corps maths',null),
      ('${id(20)}',11,3,'Quatrième matière','cours',true,null,'gratuit',1,'Corps anglais',null),
      ('${id(21)}',12,8,'Autre classe','cours',true,null,'gratuit',1,'Corps autre classe',null),
      ('${id(22)}',11,9,'Matière non rattachée','cours',true,null,'gratuit',1,'Corps hors programme',null),
      ('${id(23)}',11,1,'Fiche détaillée','fiche',true,null,'gratuit',1,'Corps fiche',null);
    alter table resources enable row level security;
    create policy resources_read on resources for select using (published and access_tier <= current_tier(auth.uid())
      and current_tier(auth.uid()) > 'gratuit');
    grant select on resources to authenticated;
  `);
  await db.exec(readFileSync(new URL("../supabase/migrations/20270224_bibliotheque_decouverte.sql", import.meta.url), "utf8"));

  const connecter = async (n: number | null) => db.exec(`
    reset role;
    select set_config('essai.moi','${n === null ? "" : id(n)}',false);
    set role authenticated;
  `);
  const liste = () => db.query<{ id: string; titre: string; matiere: string; body: string | null }>("select * from public.bibliotheque_decouverte()");
  const lire = (n: number) => db.query<{ id: string; titre: string; matiere: string; body: string | null }>(
    "select * from public.bibliotheque_decouverte($1)", [id(n)]
  );

  await connecter(1);
  const rang = (matiere: number) => createHash("md5").update(`TLE_A1:${matiere}`).digest("hex");
  const ordre = [[1,18],[2,19],[3,20]].sort(([a],[b]) => rang(a).localeCompare(rang(b))).map(([,i]) => i);
  const attendues = [10, ...ordre.slice(0,2)].map(id);
  assert.deepEqual((await liste()).rows.map((r) => r.id), attendues);
  assert.deepEqual((await liste()).rows.map((r) => r.id), attendues, "le tirage ne change pas en rechargeant");
  assert.deepEqual((await lire(ordre[2])).rows, [], "le lien direct ne donne pas accès à la quatrième matière");
  assert.ok((await liste()).rows.every((r) => r.body === null));
  assert.deepEqual((await lire(10)).rows, [{ id: id(10), titre: "Kontakte · L’essentiel", matiere: "Allemand", body: "Cours de découverte" }]);
  for (const n of [11,12,13,14,15,16,17,21,22,23]) {
    assert.deepEqual((await lire(n)).rows, [], `accès direct refusé pour ${n}`);
  }
  assert.deepEqual((await db.query("select id, file_path from public.resources")).rows, [], "aucun nouveau droit sur les téléchargements");

  await connecter(4);
  assert.deepEqual((await liste()).rows.map((r) => r.id), [id(21)]);
  assert.deepEqual((await lire(10)).rows, []);
  for (const n of [2,3,5,null]) {
    await connecter(n);
    assert.deepEqual((await liste()).rows, []);
    assert.deepEqual((await lire(10)).rows, []);
  }
  await db.exec("reset role; set role anon;");
  await assert.rejects(liste, /permission denied for function bibliotheque_decouverte/);
});
