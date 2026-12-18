import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(new URL("../supabase/migrations/20270225_signalements_tuteur.sql", import.meta.url), "utf8");
const eleve = "00000000-0000-0000-0000-000000000001";
const autre = "00000000-0000-0000-0000-000000000002";
const parent = "00000000-0000-0000-0000-000000000003";
const conv = "00000000-0000-0000-0000-000000000011";
const conv2 = "00000000-0000-0000-0000-000000000012";
const convParent = "00000000-0000-0000-0000-000000000013";

test("un élève peut signaler sa réponse, une fois, sans copier le texte", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table public.profiles(id uuid primary key, role text not null, level_id int);
      create table public.conversations(id uuid primary key, student_id uuid references public.profiles(id));
      create table public.messages(id bigint primary key, conversation_id uuid references public.conversations(id), role text, content text);
      insert into public.profiles values ('${eleve}','student',5),('${autre}','student',5),('${parent}','parent',null);
      insert into public.conversations values ('${conv}','${eleve}'),('${conv2}','${autre}'),('${convParent}','${parent}');
      insert into public.messages values (1,'${conv}','assistant','Réponse de test'), (2,'${conv}','user','Question de test'),
        (3,'${conv2}','assistant','Réponse autre compte'), (4,'${convParent}','assistant','Réponse parent');
    `);
    await db.exec(migration);
    const signaler = async (e: string, c: string, m: string, motif: string) =>
      (await db.query<{ ok: boolean }>("select signaler_reponse_tuteur($1,$2,$3,$4) ok", [e,c,m,motif])).rows[0].ok;
    assert.equal(await signaler(eleve, conv, "2", "incorrect"), false);
    assert.equal(await signaler(eleve, conv2, "3", "donnees"), false);
    assert.equal(await signaler(eleve, conv, "3", "donnees"), false);
    assert.equal(await signaler(parent, convParent, "4", "donnees"), false);
    assert.equal(await signaler(eleve, conv, "1", "invalide"), false);
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await assert.rejects(signaler(eleve, conv, "1", "inapproprie"), /permission denied/);
      await assert.rejects(db.query("select * from tutor_answer_reports"), /permission denied/);
      await db.exec("reset role");
    }

    await db.exec("set role service_role");
    assert.equal(await signaler(eleve, conv, "1", "inapproprie"), true);
    assert.equal(await signaler(eleve, conv, "1", "autre"), true);
    assert.deepEqual((await db.query("select message_id::text, reason, reviewed_at from tutor_answer_reports")).rows,
      [{ message_id: "1", reason: "inapproprie", reviewed_at: null }]);
    await db.exec("update tutor_answer_reports set reviewed_at = now()");
    await assert.rejects(db.exec("update tutor_answer_reports set reason = 'autre'"), /permission denied/);
    await db.exec("reset role");
    const colonnes = (await db.query<{ column_name:string }>("select column_name from information_schema.columns where table_name='tutor_answer_reports'")).rows;
    assert.deepEqual(new Set(colonnes.map(l=>l.column_name)), new Set(["id","message_id","reason","created_at","reviewed_at"]));
    await db.exec("delete from public.messages where id=1");
    assert.deepEqual((await db.query("select * from tutor_answer_reports")).rows, []);
  } finally {
    await db.close();
  }
});
