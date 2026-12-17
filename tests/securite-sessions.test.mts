import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = (nom: string) => readFileSync(new URL("../supabase/migrations/" + nom, import.meta.url), "utf8");
const admin = "00000000-0000-4000-8000-000000000001";
const eleve = "00000000-0000-4000-8000-000000000002";

test("sessions administrateur et hook respectent mot de passe et double vérification", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role; create role supabase_auth_admin;
      create schema auth;
      create function auth.jwt() returns jsonb language sql stable as
        $$ select nullif(current_setting('test.jwt', true), '')::jsonb $$;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
      create table auth.mfa_factors (user_id uuid, status text);
      create table profiles (id uuid primary key, role text);
      create table platform_admin_control (singleton boolean primary key, primary_admin_id uuid);
      create table admin_members (user_id uuid, active boolean, permissions text[]);
      insert into profiles values ('${admin}', 'admin'), ('${eleve}', 'student');
      insert into platform_admin_control values (true, '${admin}');
    `);
    await db.exec(migration("20270207_sessions_admin.sql"));
    await db.exec(migration("20270208_auth_admin_sessions.sql"));
    const valeur = async (sql: string) => Object.values((await db.query(sql)).rows[0] as object)[0];
    await db.exec(`select set_config('test.uid', '${admin}', false);
      select set_config('test.jwt', '{"aal":"aal1","amr":[{"method":"password"}]}', false);`);
    assert.equal(await valeur("select is_primary_admin()"), true);
    await db.exec(`insert into auth.mfa_factors values ('${admin}', 'verified');`);
    assert.equal(await valeur("select is_primary_admin()"), false);
    await db.exec(`select set_config('test.jwt', '{"aal":"aal2","amr":[{"method":"password"},{"method":"totp"}]}', false);`);
    assert.equal(await valeur("select has_admin_permission('users:manage')"), true);
    await db.exec(`select set_config('test.jwt', '{"aal":"aal2","amr":[{"method":"password"},{"method":"recovery"}]}', false);`);
    assert.equal(await valeur("select is_primary_admin()"), false);
    const hook = (id: string, methode: string, amr: unknown[]) =>
      "select admin_auth_token_hook($evt$" + JSON.stringify({ user_id: id, authentication_method: methode, claims: { amr } }) + "$evt$::jsonb)";
    assert.ok("error" in (await valeur(hook(admin, "recovery", [{ method: "recovery" }])) as object));
    assert.ok("claims" in (await valeur(hook(admin, "password", [{ method: "password" }])) as object));
    assert.ok("claims" in (await valeur(hook(admin, "token_refresh", [{ method: "password" }, { method: "totp" }])) as object));
    assert.ok("error" in (await valeur(hook(admin, "token_refresh", [{ method: "recovery" }])) as object));
    assert.ok("claims" in (await valeur(hook(eleve, "recovery", [{ method: "recovery" }])) as object));
  } finally { await db.close(); }
});
