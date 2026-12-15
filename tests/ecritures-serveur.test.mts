// Écritures directes : base Postgres en mémoire. Lancer avec : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const lire = (nom: string) => readFileSync(new URL(`../supabase/migrations/${nom}`, import.meta.url), "utf8");
const PARENT = "00000000-0000-4000-8000-000000000001";
const ENFANT = "00000000-0000-4000-8000-000000000002";
const FRERE = "00000000-0000-4000-8000-000000000003";

async function base() {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    alter default privileges grant all on tables to anon, authenticated, service_role;
    create type access_tier as enum ('gratuit', 'standard', 'premium');
    create table profiles (id uuid primary key, role text, parent_id uuid);
    create table plans (id int primary key, tier access_tier, duration_days int);
    create table payments (id uuid primary key default gen_random_uuid(), parent_id uuid, plan_id int, status text default 'pending', paid_at timestamptz);
    create table subscriptions (id uuid primary key default gen_random_uuid(), parent_id uuid, plan_id int, tier access_tier, status text, starts_at timestamptz, ends_at timestamptz);
    create table conversations (id uuid primary key default gen_random_uuid(), student_id uuid);
    create table messages (id uuid primary key default gen_random_uuid(), conversation_id uuid references conversations(id) on delete cascade, role text, content text, feedback int);
    revoke update on messages from anon, authenticated; grant update (feedback) on messages to authenticated;
    alter table conversations enable row level security;
    alter table messages enable row level security;
    create policy conv_all on conversations using (student_id = auth.uid()) with check (student_id = auth.uid());
    create policy msg_all on messages using (exists (select 1 from conversations c where c.id = conversation_id and c.student_id = auth.uid()));
    insert into profiles values ('${PARENT}', 'parent', null), ('${ENFANT}', 'student', '${PARENT}'), ('${FRERE}', 'student', '${PARENT}');
    insert into plans values (1, 'standard', 30), (2, 'premium', 30);`);
  for (const t of ["ai_global_usage", "ai_knowledge", "app_settings", "quiz_attempts", "quiz_questions", "resource_chunks",
    "resources", "study_sessions", "tier_limits", "usage_daily", "visit_counts"]) await db.exec(`create table ${t} (id int)`);
  await db.exec(lire("20270112_ecritures_serveur.sql"));
  return db;
}

test("un navigateur ne peut plus rien écrire, sauf effacer son historique et noter une réponse", async () => {
  const db = await base();
  await db.exec(`insert into conversations values ('${PARENT}', '${ENFANT}'), ('${FRERE}', '${FRERE}');
    insert into messages (conversation_id, role, content) values ('${PARENT}', 'assistant', 'x'), ('${FRERE}', 'assistant', 'y')`);
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`reset role; set test.uid = '${ENFANT}'; set role ${role}`);
    for (const sql of [
      `insert into conversations (student_id) values ('${ENFANT}')`,
      `insert into messages (conversation_id, role, content) values ('${PARENT}', 'user', 'z')`,
      "delete from messages", "update messages set content = 'z'",
      "insert into quiz_attempts values (1)", "insert into study_sessions values (1)",
      "update plans set duration_days = 999", "update subscriptions set tier = 'premium'",
      "insert into payments (status) values ('success')", "update usage_daily set id = 0",
    ]) await assert.rejects(db.exec(sql), /permission denied/, `${role} : ${sql}`);
  }
  await db.exec("update messages set feedback = 1; delete from conversations");
  await db.exec("reset role");
  assert.deepEqual((await db.query<any>("select content, feedback from messages")).rows, [{ content: "y", feedback: null }]);
});
