// Base en mémoire : l'offre Gratuit ne lit ni documents ni quiz, même en appelant la base directement.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

test("seuls Standard et Premium lisent la bibliothèque et les quiz", async () => {
  const db = new PGlite();
  await db.exec(`
    create role authenticated;
    create schema auth; create function auth.uid() returns uuid language sql as $$ select '00000000-0000-0000-0000-000000000001'::uuid $$;
    create type access_tier as enum ('gratuit', 'standard', 'premium');
    create table offre (tier access_tier); insert into offre values ('gratuit');
    create function current_tier(uuid) returns access_tier language sql security definer as $$ select tier from public.offre $$;
    create table resources (id int, published boolean, access_tier access_tier);
    insert into resources values (1, true, 'gratuit'), (2, true, 'standard'), (3, true, 'premium'), (4, false, 'gratuit');
    create table quiz_questions (id int, published boolean); insert into quiz_questions values (1, true), (2, false);
    alter table resources enable row level security; alter table quiz_questions enable row level security;
    create policy resources_read on resources for select using (auth.uid() is not null and published and access_tier <= current_tier(auth.uid()));
    create policy quiz_questions_read on quiz_questions for select using (auth.uid() is not null and published);
    grant usage on schema auth to authenticated; grant select on resources, quiz_questions to authenticated;
  `);
  const lire = async (tier: string) => {
    await db.exec(`reset role; update offre set tier = '${tier}'; set role authenticated;`);
    const ids = async (t: string) => (await db.query<{ id: number }>(`select id from ${t} order by id`)).rows.map((r) => r.id);
    return [await ids("resources"), await ids("quiz_questions")];
  };
  assert.deepEqual(await lire("gratuit"), [[1], [1]]);
  await db.exec("reset role");
  await db.exec(readFileSync(new URL("../supabase/migrations/20270116_gratuit_sans_bibliotheque.sql", import.meta.url), "utf8"));
  assert.deepEqual(await lire("gratuit"), [[], []]);
  assert.deepEqual(await lire("standard"), [[1, 2], [1]]);
  assert.deepEqual(await lire("premium"), [[1, 2, 3], [1]]);
});
