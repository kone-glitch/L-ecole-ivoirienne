// Base en mémoire : un élève ne lit que les documents de sa classe, même en appelant la base directement.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

test("3e, Terminale et parent : chacun sa classe", async () => {
  const db = new PGlite();
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const [TROISIEME, TERMINALE, GRATUIT, PARENT, ADMIN] = [1, 2, 3, 4, 5].map(id);
  await db.exec(`
    create role authenticated;
    create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('essai.moi', true), '')::uuid $$;
    create type access_tier as enum ('gratuit', 'standard', 'premium');
    create table profiles (id uuid primary key, role text, level_id int);
    insert into profiles values ('${TROISIEME}', 'student', 5), ('${TERMINALE}', 'student', 10), ('${GRATUIT}', 'student', 5), ('${PARENT}', 'parent', null), ('${ADMIN}', 'admin', null);
    create function current_tier(p uuid) returns access_tier language sql security definer as $$ select (case when p = '${GRATUIT}' then 'gratuit' else 'standard' end)::public.access_tier $$;
    create function is_admin() returns boolean language sql security definer as $$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;
    create table resources (id int, level_id int not null, published boolean, access_tier access_tier);
    insert into resources values (1, 5, true, 'standard'), (2, 10, true, 'standard'), (3, 5, false, 'standard'), (4, 5, true, 'premium'), (5, 10, true, 'gratuit');
    alter table resources enable row level security; alter table profiles enable row level security;
    create policy soi on profiles for select using (id = auth.uid());
    create policy admin_all_resources on resources using (is_admin());
    create policy resources_read on resources for select using (auth.uid() is not null and published and access_tier <= current_tier(auth.uid()));
    grant usage on schema auth to authenticated; grant select on resources, profiles to authenticated;`);
  const lire = async (moi: string) => {
    await db.exec(`reset role; select set_config('essai.moi', '${moi}', false); set role authenticated;`);
    return (await db.query<{ id: number }>("select id from resources order by id")).rows.map((r) => r.id);
  };
  assert.deepEqual(await lire(TROISIEME), [1, 2, 5], "avant : les classes se mélangent");
  await db.exec("reset role");
  await db.exec(readFileSync(new URL("../supabase/migrations/20270120_documents_par_classe.sql", import.meta.url), "utf8"));
  assert.deepEqual(await lire(TROISIEME), [1]);
  assert.deepEqual(await lire(TERMINALE), [2, 5]);
  assert.deepEqual(await lire(GRATUIT), []);
  assert.deepEqual(await lire(PARENT), []);
  assert.deepEqual(await lire(""), []);
  assert.deepEqual(await lire(ADMIN), [1, 2, 3, 4, 5], "l'administration garde tout");
});
