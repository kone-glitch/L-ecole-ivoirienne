import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { comparerLecons, lirePositions, numeroInterneLecon, numerosAffiches } from "../lib/ordre-lecons.ts";
import { classerRessources, nomLeconClassee } from "../lib/lecons.ts";

test("le rang d’affichage trie sans changer le numéro qui relie la leçon", () => {
  const ordre = { 1: 8, 3: 1, 4: 3 };
  assert.deepEqual([1, 2, 3, 4].sort((a, b) => comparerLecons(ordre, a, b)), [3, 4, 1, 2]);
  assert.equal(numeroInterneLecon(3), 3);
  assert.equal(numeroInterneLecon(0), null);
  const r = [
    { no: 1, titre: "Nombres complexes", cle: "lei-tle-d-maths-8-gratuit" },
    { no: 3, titre: "Limites et continuité", cle: "lei-tle-d-maths-1-gratuit" },
  ];
  const resultat = classerRessources(r, {
    positions: ordre,
    programme: [{ numero: 1, titre: "Étiquette historique étrangère" }],
    numero: (x) => x.no, titre: (x) => x.titre, cleLecon: (x) => x.cle, type: () => "cours",
  });
  assert.deepEqual(resultat.lecons.map((x) => [x.numero, x.titre]), [[3, "Limites et continuité"], [1, "Nombres complexes"]]);
});

test("les numéros affichés se suivent sans écraser les rangs ou les titres enregistrés", () => {
  const positions = { 3: 1, 12: 2, 4: 4, 1: 8 };
  assert.deepEqual(numerosAffiches(positions), { 3: 1, 12: 2, 4: 3, 1: 4 });
  assert.equal(nomLeconClassee(positions, 3, "Leçon 3 : Limites et continuité"), "Leçon 1 : Limites et continuité");
  assert.equal(nomLeconClassee(positions, 12, "Leçon n°12 — Probabilité"), "Leçon 2 : Probabilité");
  assert.equal(nomLeconClassee(positions, 4, "Leçon 4 : Dérivabilité"), "Leçon 3 : Dérivabilité");
  assert.equal(nomLeconClassee(positions, 2, "Leçon 2 : Complément"), "Complément");
  assert.equal(nomLeconClassee({}, 3, "Leçon 3 : Limites"), "Leçon 3 : Limites");
  assert.equal(positions[4], 4);
});

test("ordre du formulaire : rangs espacés, validation des doublons et refus des valeurs non entières", () => {
  const f = new FormData();
  f.set("rang-3", "1");
  f.set("rang-1", "8");
  f.set("rang-5", "");
  assert.deepEqual(lirePositions(f), [{ lecon_no: 3, position: 1 }, { lecon_no: 1, position: 8 }]);
  f.set("rang-5", "8");
  assert.equal(lirePositions(f), null);
  f.set("rang-5", "1.5");
  assert.equal(lirePositions(f), null);
});

test("le classement en base n’écrit ni sur les cours ni sur les quiz", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table levels (id int primary key, code text); insert into levels values (10,'TLE_D'),(2,'6EME'),(3,'5EME');
      create table subjects (id int primary key, slug text); insert into subjects values (1,'maths');
      create table resources (level_id int, subject_id int, lecon_no int, type text, cle_lecon text, title text, publier_le text);
      insert into resources values (10,1,3,'cours','stable','Limites et continuité','2026-12-28'),
        (10,1,1,'cours','stable2','Nombres complexes','2026-12-21'),
        (10,1,4,'cours','autre','Titre différent','2027-01-01'),
        (2,1,8,'cours','seg','Leçon 8 : Segments','2027-01-01'),
        (3,1,2,'cours','p1','Nombres premiers','2027-01-01'),
        (3,1,3,'cours','p2','Nombres premiers','2027-01-01');
      create table quiz (lecon_no int, id text); insert into quiz values (3,'q');
    `);
    await db.exec(readFileSync(new URL("../supabase/migrations/20270210_ordre_lecons.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("../supabase/migrations/20270211_ordre_maths_dpfc.sql", import.meta.url), "utf8"));
    await db.exec(readFileSync(new URL("../supabase/migrations/20270212_ordre_maths_college_lycee.sql", import.meta.url), "utf8"));
    assert.deepEqual((await db.query("select level_id,lecon_no,position from ordre_lecons where level_id in (2,3)")).rows,
      [{level_id:2,lecon_no:8,position:4}]);
    assert.deepEqual((await db.query("select lecon_no,position from ordre_lecons where level_id=10 order by position")).rows,
      [{ lecon_no: 3, position: 1 }, { lecon_no: 1, position: 8 }]);
    await assert.rejects(db.query("select ordre_lecons_regler(10,1,$1::jsonb)", [JSON.stringify([{lecon_no:3,position:1},{lecon_no:1,position:1}])]), /ordre invalide/);
    await assert.rejects(db.query("select ordre_lecons_regler(10,1,$1::jsonb)", [JSON.stringify([{lecon_no:99,position:1}])]), /ordre invalide/);
    await db.query("select ordre_lecons_regler(10,1,$1::jsonb)", [JSON.stringify([{lecon_no:3,position:2},{lecon_no:1,position:7}])]);
    assert.deepEqual((await db.query("select lecon_no, position from ordre_lecons where level_id=10 order by position")).rows,
      [{ lecon_no: 3, position: 2 }, { lecon_no: 1, position: 7 }]);
    assert.deepEqual((await db.query("select lecon_no,cle_lecon,publier_le from resources where cle_lecon='stable'")).rows,
      [{ lecon_no: 3, cle_lecon: "stable", publier_le: "2026-12-28" }]);
    assert.deepEqual((await db.query("select id,lecon_no from quiz")).rows,[{ id:"q", lecon_no:3 }]);
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select * from ordre_lecons"), /permission denied/);
  } finally {
    await db.close();
  }
});
