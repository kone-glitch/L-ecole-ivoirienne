// Grille de prix : base en mémoire, reprise des prix en ligne au 16/12/2026.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const sql = (f: string) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8");

test("grille cohérente, et aucun prix modifié entre-temps n'est écrasé", async () => {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create type access_tier as enum ('gratuit', 'standard', 'premium'); create type billing_period as enum ('jour', 'semaine', 'mois', 'annee');
    create table plans (id int primary key, tier access_tier, period billing_period, price_xof int);
    insert into plans values (1,'standard','jour',320),(2,'standard','semaine',1020),(3,'standard','mois',3020),(4,'standard','annee',25020),
      (5,'premium','jour',520),(6,'premium','semaine',1820),(7,'premium','mois',5020),(8,'premium','annee',45020);
    create table special_formules (id int primary key, duree_jours int); insert into special_formules values (1, 7), (2, 30);
    create table special_tarifs (id int primary key, formule_id int, parcours text, level_id int, concours_id int, specialite_id int, subject_id int, prix_xof int);
    insert into special_tarifs values (1, 1, 'scolaire', null, null, null, null, 350), (2, 2, 'scolaire', null, null, null, null, 1000);`);
  await db.exec(sql("20270106_tarifs_parcours.sql"));
  await db.exec("update plans set price_xof = 9000 where id = 1");
  await assert.rejects(db.exec(sql("20270126_prix_arrondis.sql")), /PRIX_DEJA_MODIFIES/);
  await db.exec("rollback; update plans set price_xof = 320 where id = 1");
  await db.exec(sql("20270126_prix_arrondis.sql"));

  const lignes = (await db.query<any>("select 'scolaire' parcours, tier::text, period::text, price_xof from plans union all select parcours, tier::text, period::text, price_xof from plans_parcours")).rows;
  const prix = (p: string, t: string, d: string): number => lignes.find((l) => l.parcours === p && l.tier === t && l.period === d).price_xof;
  const FRAIS: Record<string, number> = { jour: 25, semaine: 30, mois: 70, annee: 70 };
  for (const t of ["standard", "premium"]) {
    for (const p of ["scolaire", "concours", "combine"]) {
      assert.equal(prix(p, t, "annee") - 70, (prix(p, t, "mois") - 70) * 8);
      assert.ok(prix(p, t, "jour") * 7 > prix(p, t, "semaine") && prix(p, t, "semaine") * 4 > prix(p, t, "mois"));
    }
    for (const d of ["jour", "semaine", "mois", "annee"]) {
      assert.ok(prix("combine", t, d) > prix("concours", t, d));
      assert.ok(prix("combine", t, d) < prix("concours", t, d) + prix("scolaire", t, d));
    }
  }
  assert.ok(lignes.every((l) => l.price_xof >= 200 && (l.price_xof - FRAIS[l.period]) % 100 === 0));
  const special = (await db.query<any>("select prix_xof from special_tarifs order by id")).rows.map((l) => l.prix_xof);
  assert.deepEqual(special, [530, 1570]);
  assert.deepEqual(["jour", "semaine", "mois", "annee"].flatMap((d) => [prix("scolaire", "standard", d), prix("scolaire", "premium", d)]),
    [325, 525, 1030, 1830, 3070, 5070, 24070, 40070]);
});
