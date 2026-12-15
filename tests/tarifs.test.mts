// Tarifs concours et combinée : base Postgres en mémoire. Lancer avec : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const SQL = readFileSync(new URL("../supabase/migrations/20270106_tarifs_parcours.sql", import.meta.url), "utf8");

test("tarifs préparés : complets, cohérents, modifiables par le serveur seulement", async () => {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create type access_tier as enum ('gratuit', 'standard', 'premium');
    create type billing_period as enum ('jour', 'semaine', 'mois', 'annee');
    alter default privileges grant all on tables to anon, authenticated, service_role;`);
  await db.exec(SQL);
  const lignes = (await db.query<any>("select * from plans_parcours")).rows;
  assert.equal(lignes.length, 16);
  const scolaire: Record<string, number[]> = { standard: [320, 1020, 3020, 25020], premium: [520, 1820, 5020, 45020] };
  const periodes = ["jour", "semaine", "mois", "annee"];
  for (const tier of ["standard", "premium"]) periodes.forEach((periode, i) => {
    const prix = (p: string) => lignes.find((l) => l.parcours === p && l.tier === tier && l.period === periode).price_xof;
    assert.ok(prix("combine") > prix("concours"), `${tier} ${periode}`);
    assert.ok(prix("combine") < prix("concours") + scolaire[tier][i], `${tier} ${periode}`);
  });
  await db.exec("set role service_role");
  await db.exec("update plans_parcours set price_xof = 4525 where id = 3");
  await assert.rejects(db.exec("update plans_parcours set price_xof = 4521 where id = 3"), /check/);
  await assert.rejects(db.exec("update plans_parcours set tier = 'premium' where id = 3"), /permission denied/);
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`reset role; set role ${role}`);
    await assert.rejects(db.exec("select * from plans_parcours"), /permission denied/);
  }
});
