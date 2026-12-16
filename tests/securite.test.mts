import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { regleContenu } from "../lib/csp.ts";
import { estUnPdf } from "../lib/fichiers.ts";
import { memeOrigine } from "../lib/origine.ts";
import { sessionParMotDePasse } from "../lib/session-recente.ts";

const lire = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const fichiers = (d: string): string[] => readdirSync(new URL(`../${d}`, import.meta.url)).flatMap((n) => {
  const f = `${d}/${n}`;
  return statSync(new URL(`../${f}`, import.meta.url)).isDirectory() ? fichiers(f) : /\.tsx?$/.test(n) ? [f] : [];
});
const source = [...fichiers("app"), ...fichiers("lib")].map((f) => ({ f, t: lire(f) }));

test("XSS : aucun script sans le code de la page", () => {
  const regle = regleContenu("abc");
  const scripts = regle.split("; ").find((r) => r.startsWith("script-src"))!;
  assert.equal(scripts, "script-src 'self' 'nonce-abc' 'strict-dynamic'");
  assert.match(regle, /default-src 'self'/);
  assert.match(regle, /form-action 'self'/);
});

test("XSS : un seul affichage de HTML, celui des formules, en mode non fiable", () => {
  assert.deepEqual(source.filter((s) => s.t.includes("dangerouslySetInnerHTML")).map((s) => s.f), ["app/eleve/tuteur/Maths.tsx"]);
  assert.match(lire("app/eleve/tuteur/Maths.tsx"), /trust: false/);
});

test("CSRF : une demande venue d'un autre site est refusée", () => {
  const r = (origin?: string) => new Request("http://x/", { headers: { host: "ecole.test", ...(origin ? { origin } : {}) } });
  assert.equal(memeOrigine(r("https://ecole.test")), true);
  for (const o of ["https://pirate.test", "https://ecole.test.pirate.test", "null", undefined]) assert.equal(memeOrigine(r(o)), false);
});

test("envoi : un faux PDF est refusé", () => {
  const o = (t: string) => new TextEncoder().encode(t);
  assert.equal(estUnPdf(o("%PDF-1.7\n...\n%%EOF\n")), true);
  for (const t of ["<html><script>1</script></html>", "MZ programme", "%PDF-1.7 coupé", ""]) assert.equal(estUnPdf(o(t)), false);
});

test("admin : une session par lien ou SMS ne donne pas accès", () => {
  const j = (amr: unknown) => `x.${Buffer.from(JSON.stringify({ amr })).toString("base64url")}.y`;
  assert.equal(sessionParMotDePasse(j([{ method: "password" }])), true);
  for (const m of ["recovery", "otp", "magiclink"]) assert.equal(sessionParMotDePasse(j([{ method: m }])), false);
  assert.equal(sessionParMotDePasse(null), false);
});

test("admin : chaque action et chaque page passe par un contrôle du serveur", () => {
  const actions = source.filter((s) => s.f.startsWith("app/admin/") && /^﻿?"use server"/.test(s.t));
  assert.ok(actions.length > 10);
  for (const { f, t } of actions)
    for (const bloc of t.split(/^export async function /m).slice(1))
      assert.match(bloc, /(requireAdminPermission|requirePrincipalAdmin|getAdminContext)\(|redirect\("\/admin"\)/, `${f} : ${bloc.slice(0, 40)}`);
  assert.match(lire("app/admin/layout.tsx"), /getAdminContext\(/);
  assert.match(lire("middleware.ts"), /startsWith\("\/admin"\)/);
});

test("clés : aucun fichier envoyé au navigateur n'utilise une clé secrète", () => {
  for (const { f, t } of source.filter((s) => /^﻿?["']use client["']/.test(s.t)))
    assert.doesNotMatch(t, /process\.env\.(?!NODE_ENV|NEXT_PUBLIC_)|supabase\/admin/, f);
  for (const { f, t } of source) assert.doesNotMatch(t, /NEXT_PUBLIC_\w*(SECRET|SERVICE|PRIVATE)/, f);
});

test("base : visiteur bloqué, compte limité à ses données", async () => {
  const [A, B] = ["00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002"];
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth;
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    create table profiles (id uuid primary key, full_name text);
    create table conversations (id uuid primary key, student_id uuid);
    create table messages (id int, conversation_id uuid, feedback int);
    create table plans (id int);
    ${["ai_global_usage", "ai_knowledge", "app_settings", "payments", "quiz_attempts", "resource_chunks", "study_sessions", "subscriptions", "usage_daily", "visit_counts"].map((t) => `create table ${t} (id int);`).join("")}
    create function rls_auto_enable() returns int language sql security definer as $$ select 1 $$;
    create function admin_site_review_stats() returns int language sql as $$ select 1 $$;
    alter table profiles enable row level security; alter table messages enable row level security;
    create policy lecture on profiles for select using (id = auth.uid());
    create policy profiles_update_self on profiles for update using (id = auth.uid());
    create policy lecture on messages for select using (true);
    create policy msg_feedback on messages for update using (exists (select 1 from conversations c where c.id = messages.conversation_id and c.student_id = auth.uid()));
    insert into profiles values ('${A}', 'a'), ('${B}', 'b');
    insert into conversations values ('${A}', '${A}'), ('${B}', '${B}'); insert into messages values (1, '${A}', null), (2, '${B}', null);`);
  await db.exec(lire("supabase/migrations/20270123_durcissement_acces.sql"));
  await db.exec("create table nouvelle (id int); set role anon");
  for (const t of ["payments", "subscriptions", "conversations", "messages", "app_settings", "usage_daily"])
    await assert.rejects(db.exec(`select * from ${t}`), /permission denied/, t);
  await assert.rejects(db.exec("select rls_auto_enable()"), /permission denied/);
  await db.exec("select * from plans");
  await db.exec(`reset role; set test.uid = '${A}'; set role authenticated`);
  await assert.rejects(db.exec("insert into nouvelle values (1)"), /permission denied/);
  await db.exec("update messages set feedback = 1; update profiles set full_name = 'z'");
  await assert.rejects(db.exec(`update messages set conversation_id = '${B}' where id = 1`), /row-level security/);
  await db.exec("reset role");
  assert.deepEqual((await db.query("select id, feedback from messages order by id")).rows, [{ id: 1, feedback: 1 }, { id: 2, feedback: null }]);
  assert.deepEqual((await db.query("select full_name from profiles order by id")).rows, [{ full_name: "z" }, { full_name: "b" }]);
  await db.exec(lire("supabase/rollback/20270123_durcissement_acces.sql"));
  await db.exec("set role anon; select * from payments");
});

test("connexion : le onzième essai est bloqué, un autre compte reste libre", async () => {
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  await db.exec(lire("supabase/migrations/20270107_limites_tentatives.sql"));
  const essai = async (cle: string) => ((await db.query(`select public.consommer_tentative('${cle}', 10, 900) ok`)).rows[0] as { ok: boolean }).ok;
  for (let i = 0; i < 10; i++) assert.equal(await essai("a".repeat(64)), true);
  assert.equal(await essai("a".repeat(64)), false);
  assert.equal(await essai("b".repeat(64)), true);
});
