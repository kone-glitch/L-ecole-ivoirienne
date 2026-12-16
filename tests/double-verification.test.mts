import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { codeManquant, facteurActif, lireCode, sessionAvecCode } from "../lib/double-verification.ts";

const jeton = (contenu: object) => `x.${Buffer.from(JSON.stringify(contenu)).toString("base64url")}.y`;
const ACTIF = [{ id: "f", factor_type: "totp", status: "verified" }];
const lire = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("double vérification : sans le code, l'administration reste fermée", () => {
  assert.equal(codeManquant(ACTIF, jeton({ aal: "aal1" })), true);
  assert.equal(codeManquant(ACTIF, jeton({})), true);
  assert.equal(codeManquant(ACTIF, "illisible"), true);
  assert.equal(codeManquant(ACTIF, null), true);
  assert.equal(codeManquant(ACTIF, jeton({ aal: "aal2" })), false);
  assert.equal(sessionAvecCode(jeton({ aal: "aal1" })), false);
});

test("double vérification : pas encore activée, rien ne bloque", () => {
  for (const f of [undefined, null, [], [{ id: "f", factor_type: "totp", status: "unverified" }]]) {
    assert.equal(codeManquant(f, jeton({ aal: "aal1" })), false);
    assert.equal(facteurActif(f), null);
  }
  assert.equal(lireCode("123 456"), "123456");
  for (const c of ["", "12345", "1234567", "abcdef", null]) assert.equal(lireCode(c), null);
});

test("double vérification : les deux portes de l'administration la contrôlent", () => {
  const acces = lire("lib/admin-access.ts");
  assert.equal(acces.match(/codeManquant\(user\.factors/g)?.length, 2);
  assert.equal(lire("app/admin/double-verification/actions.ts").match(/await getAdminContext\(\);\s+const \{ supabase, user \}/g)?.length, 3);
});

test("double vérification : la base refuse aussi les droits sans le code", async () => {
  const db = new PGlite();
  const [A, S, P] = [1, 2, 3].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('t.jwt', true), ''), '{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
    create table auth.mfa_factors (user_id uuid, status text);
    create table platform_admin_control (singleton boolean, primary_admin_id uuid); insert into platform_admin_control values (true, '${A}');
    create table admin_members (user_id uuid, active boolean, permissions text[]); insert into admin_members values ('${S}', true, '{stats:read}');`);
  await db.exec(lire("supabase/migrations/20270129_double_verification_admin.sql"));
  const droits = async (sub: string, aal: string) => {
    await db.query("select set_config('t.jwt', $1, false)", [JSON.stringify({ sub, aal })]);
    return Object.values((await db.query("select is_primary_admin(), has_admin_permission('stats:read')")).rows[0] as object);
  };
  assert.deepEqual(await droits(A, "aal1"), [true, true], "pas activée : comme avant");
  assert.deepEqual(await droits(S, "aal1"), [false, true]);
  await db.exec(`insert into auth.mfa_factors values ('${A}', 'verified'), ('${S}', 'verified'), ('${P}', 'verified')`);
  assert.deepEqual(await droits(A, "aal1"), [false, false], "mot de passe volé : refusé");
  assert.deepEqual(await droits(S, "aal1"), [false, false]);
  assert.deepEqual(await droits(A, "aal2"), [true, true]);
  assert.deepEqual(await droits(S, "aal2"), [false, true]);
  assert.deepEqual(await droits(P, "aal2"), [false, false], "le code ne donne aucun droit");
  await db.exec("select set_config('t.jwt', '', false)");
  assert.deepEqual(Object.values((await db.query("select is_primary_admin()")).rows[0] as object), [false]);
});
