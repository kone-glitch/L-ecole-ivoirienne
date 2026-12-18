import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { conserveRetourEleve, dateNaissanceEleve, lienDateNaissance, naissanceManquante } from "../lib/naissance-eleve.ts";

test("only an existing student without a date is redirected; deep links and checkout survive", () => {
  assert.ok(naissanceManquante({ role: "student", birth_date: null }));
  assert.ok(!naissanceManquante({ role: "student", birth_date: "2011-03-05" }));
  for (const role of ["parent", "admin", "candidate"]) assert.ok(!naissanceManquante({ role, birth_date: null }));
  const bibliotheque = "/eleve/bibliotheque?ressource=exemple#ressource-exemple";
  assert.equal(conserveRetourEleve(bibliotheque), bibliotheque);
  const checkout = "/paiement/choisir?plan=51&retour=%2Feleve%2Foffres";
  assert.equal(conserveRetourEleve(checkout), checkout);
  assert.equal(conserveRetourEleve("/eleve/cours?matiere=2&_rsc=a"), "/eleve/cours?matiere=2");
  assert.equal(new URL(lienDateNaissance(bibliotheque), "https://localhost").searchParams.get("retour"), bibliotheque);
  for (const mauvais of [
    "//ailleurs.test", "/\\ailleurs.test", "https://ailleurs.test/eleve", "/eleve%2fpaypal",
    "/eleve/%2e%2e/admin", "/eleve/date-naissance?retour=/eleve", "/admin", "/abc",
    "/paiement/choisir?plan=4&retour=%2F%2Failleurs.test", "/eleve\n", "/eleve/%5cbidon"
  ]) assert.equal(conserveRetourEleve(mauvais), "/eleve");
});

test("rejects impossible, future or implausible dates without guessing the user's age", () => {
  const now = new Date("2026-12-18T20:00:00.000Z");
  for (const date of ["", "2008-02-30", "2026-12-19", "2022-12-19", "1905-12-18", "2026-12-18"])
    assert.equal(dateNaissanceEleve(date, now), null);
  assert.equal(dateNaissanceEleve("2012-02-29", now), "2012-02-29");
  assert.equal(dateNaissanceEleve("2022-12-18", now), "2022-12-18");
});

test("SQL records only auth.uid()'s date once, keeps other accounts untouched, clears stale proof", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create schema auth; create role anon; create role authenticated; create role service_role;" +
      "create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;" +
      "create table public.profiles (id uuid primary key, role text, birth_date date, adult_verified_at timestamptz);" +
      "insert into public.profiles values ('00000000-0000-4000-8000-000000000011','student',null,'2025-01-01T00:00:00Z')," +
      "('00000000-0000-4000-8000-000000000022','parent',null,null), ('00000000-0000-4000-8000-000000000033','student',null,null);"
    );
    await db.exec(await readFile(new URL("../supabase/migrations/20270309_eleve_date_naissance_manquante.sql", import.meta.url), "utf8"));
    const call = async (date: string) => (await db.query<{ statut: string }>(
      "select public.eleve_renseigner_date_naissance($1::date) statut", [date]
    )).rows[0].statut;
    await db.exec("set role anon");
    await assert.rejects(() => call("2008-09-07"), /permission denied/);
    await db.exec("reset role; set role authenticated");
    assert.equal(await call("2008-09-07"), "refus");
    await db.exec("set request.jwt.claim.sub='00000000-0000-4000-8000-000000000022'");
    assert.equal(await call("2008-09-07"), "refus");
    await db.exec("set request.jwt.claim.sub='00000000-0000-4000-8000-000000000011'");
    for (const date of ["infinity","2300-01-01","1900-01-01"]) assert.equal(await call(date), "date");
    assert.equal(await call("2008-09-07"), "enregistree");
    assert.equal(await call("1999-10-08"), "deja");
    await db.exec("reset role");
    assert.deepEqual((await db.query("select birth_date::text, adult_verified_at from public.profiles order by id")).rows,
      [{ birth_date: "2008-09-07", adult_verified_at: null }, { birth_date: null, adult_verified_at: null }, { birth_date: null, adult_verified_at: null }]);
  } finally {
    await db.close();
  }
});
