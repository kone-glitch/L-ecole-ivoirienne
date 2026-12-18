import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const dbCode = (filename: string) => readFileSync(new URL(`../supabase/migrations/${filename}`,import.meta.url),"utf8");
const ancien = dbCode("20270118_examens_blancs.sql").split("drop function public.quiz_enregistrer(uuid, text, integer, integer, jsonb);")[1].split("revoke all on function public.examen_noter")[0];
const migration = dbCode("20270228_devoirs_notes_ponderees.sql");

test("enregistre un devoir verrouillé, corrige au barème et garde le grand examen distinct", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create type public.access_tier as enum ('gratuit','standard','premium');
      create table public.quiz (id uuid primary key default gen_random_uuid(), title text not null, level_id int, subject_id int,
        published boolean default false, duree_minutes int, giga boolean not null default false, sujet text,
        offre public.access_tier, updated_at timestamptz, lecon text, lecon_no int);
      create table public.quiz_questions (id uuid primary key default gen_random_uuid(), quiz_id uuid references public.quiz, position int, question text,
        choices jsonb, correct_index int, explanation text, notion text, points numeric, exercice text, published boolean);
      create table public.quiz_attempts (id uuid primary key default gen_random_uuid(), student_id uuid, quiz_id uuid, quiz_title text,
        subject_id int, score numeric, total numeric, detail jsonb, created_at timestamptz default now(), examen boolean not null default false);
      create table public.profiles (id uuid primary key, level_id int, role text);
      create table public.tier_limits (tier public.access_tier, quizzes_per_day int);
      create function public.current_tier(uuid) returns public.access_tier language sql as 'select ''standard''::public.access_tier';
      create function public.examen_autorise(uuid,int,public.access_tier) returns boolean language sql as 'select true';
      insert into public.profiles values ('00000000-0000-0000-0000-000000000001',1,'student');
      insert into public.tier_limits values ('standard',10);
      insert into public.quiz (id,title,duree_minutes,giga) values
        ('00000000-0000-0000-0000-000000000002','Grand examen',60,true),
        ('00000000-0000-0000-0000-000000000003','Examen blanc',60,false);
      insert into public.quiz_attempts (quiz_id,examen) values
        ('00000000-0000-0000-0000-000000000002',true), ('00000000-0000-0000-0000-000000000003',true), (null,true);
    `);
    await db.exec(ancien);
    await db.exec(migration);
    const types = await db.query("select categorie_note from public.quiz_attempts order by categorie_note");
    assert.deepEqual(types.rows,["examen_blanc","examen_non_classe","grand_examen"].map((categorie_note) => ({categorie_note})));
    await db.exec("set role authenticated");
    await assert.rejects(() => db.query(`select public.quiz_enregistrer_avec_devoir(null,'Aucun droit',1,2,'[]',null,false,null,'standard',true,null,null)`),/permission denied/);
    await db.exec("reset role");
    const questions = JSON.stringify([{question:"Une réponse ?",choix:["oui","non"],correct:0,points:3},{question:"Une autre ?",choix:["oui","non"],correct:0,points:2}]);
    const cree = await db.query<{id:string}>(`select public.quiz_enregistrer_avec_devoir(null,'Devoir test',1,2,$1,null,false,null,'standard',true,'Français',4) id`,[questions]);
    const id = cree.rows[0].id;
    const etat = await db.query("select devoir,published,lecon_no from public.quiz where id=$1",[id]);
    assert.deepEqual(etat.rows,[{devoir:true,published:false,lecon_no:4}]);
    const tentative = () => db.query<{status:string;attempt_id:string}>(`select * from public.quiz_corriger('00000000-0000-0000-0000-000000000001',$1,
      (select jsonb_build_object(id::text,0) from public.quiz_questions where quiz_id=$1 and position=1))`,[id]);
    assert.equal((await tentative()).rows[0].status,"introuvable");
    await db.query("update public.quiz set published=true where id=$1",[id]);
    const corrige = (await tentative()).rows[0];
    assert.equal(corrige.status,"ok");
    const note = await db.query("select score::float,total::float,categorie_note from public.quiz_attempts where id=$1",[corrige.attempt_id]);
    assert.deepEqual(note.rows,[{score:3,total:5,categorie_note:"devoir"}]);
    await assert.rejects(() => db.query(`select public.quiz_enregistrer_avec_devoir($1,'Quiz test',1,2,$2,null,false,null,'standard',false,null,null)`,[id,questions]),/Type verrouillé/);
  } finally { await db.close(); }
});
