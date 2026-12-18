import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const dbCode = (filename: string) => readFileSync(new URL(`../supabase/migrations/${filename}`,import.meta.url),"utf8");
const ancien = dbCode("20270118_examens_blancs.sql").split("drop function public.quiz_enregistrer(uuid, text, integer, integer, jsonb);")[1].split("revoke all on function public.examen_noter")[0];
const migration = dbCode("20270228_devoirs_notes_ponderees.sql");

test("quiz chronométré : secrets, reprise, fermeture, correction unique et note sur dix", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create type public.access_tier as enum ('gratuit','standard','premium');
      create table public.subjects (id integer primary key);
      insert into public.subjects values (2);
      create table public.quiz (id uuid primary key default gen_random_uuid(), title text not null, level_id int, subject_id int,
        published boolean default false, duree_minutes int, giga boolean not null default false, sujet text,
        offre public.access_tier, updated_at timestamptz, lecon text, lecon_no int, ouvre_le timestamptz, ferme_le timestamptz);
      create table public.quiz_questions (id uuid primary key default gen_random_uuid(), quiz_id uuid references public.quiz, position int, question text,
        choices jsonb, correct_index int, explanation text, notion text, points numeric, exercice text, published boolean);
      create table public.quiz_attempts (id uuid primary key default gen_random_uuid(), student_id uuid, quiz_id uuid, quiz_title text,
        subject_id int, score numeric, total numeric, detail jsonb, created_at timestamptz default now(), examen boolean not null default false, duree_secondes int);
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
    await db.exec(dbCode("20270301_quiz_chronos.sql"));
    const qa = (question: string, choix: string[], correct: number, points: number) => ({question,choix,correct,points, explication:"Explication"});
    const questions = [qa("Somme ?",["4","5"],0,2), {...qa("Ville ?",[],-1,3), variantes:["Yamoussoukro","Yam"]}];
    const pupil="00000000-0000-0000-0000-000000000001";
    const create=async (ferme: string|null=null) => (await db.query<{id:string}>(`select public.quiz_enregistrer_chrono(null,'Quiz test',1,2,$1,null,false,null,'standard',false,null,null,600,null,$2) id`,[JSON.stringify(questions),ferme])).rows[0].id;
    const id=await create();
    await db.query("update public.quiz set published=true where id=$1",[id]);
    await db.exec("set role authenticated");
    await assert.rejects(() => db.query(`select public.quiz_chrono($1,$2,'lire')`,[pupil,id]),/permission denied/);
    await assert.rejects(() => db.query("select * from public.quiz_chrono_sessions"),/permission denied/);
    await db.exec("reset role");
    const call=async (action:string, question:string|null=null, reponse:unknown=null, quiz=id, student=pupil) =>
      (await db.query<{d:any}>(`select public.quiz_chrono($1,$2,$3,$4,$5) d`,[student,quiz,action,question,reponse===null?null:JSON.stringify(reponse)])).rows[0].d;
    assert.equal((await call("lire")).statut,"pret");
    assert.equal((await call("lire",null,null,id,"00000000-0000-0000-0000-000000000090")).statut,"indisponible");
    const debut=await call("commencer");
    assert.equal(debut.statut,"cours");
    assert.equal(debut.questions.length,2);
    assert.deepEqual(debut.questions[1].choices,[]);
    assert.ok(!JSON.stringify(debut).includes("Yamoussoukro"));
    assert.ok(!JSON.stringify(debut).includes("Explication"));
    assert.equal((await call("sauver",debut.questions[0].id,0)).statut,"sauve");
    assert.equal((await call("sauver",debut.questions[1].id,"  YaM  ")).statut,"sauve");
    const reprise=await call("lire");
    assert.equal(reprise.echeance,debut.echeance);
    assert.equal(reprise.reponses[debut.questions[1].id],"  YaM  ");
    await assert.rejects(() => db.query("insert into public.quiz_attempts(quiz_id) values ($1)",[id]),/session chronométrée/);
    const fin=await call("terminer");
    assert.equal(fin.statut,"termine");
    assert.equal((await call("terminer")).resultat,fin.resultat);
    assert.equal((await call("sauver",debut.questions[0].id,1)).resultat,fin.resultat);
    const noted=(await db.query<{score:number;total:number;detail:any}>(`select score::float,total::float,detail from public.quiz_attempts where id=$1`,[fin.resultat])).rows[0];
    assert.equal(noted.score,10); assert.equal(noted.total,10);
    assert.equal(noted.detail[1].reponse_saisie,"  YaM  ");
    const dateFin=new Date(Date.now()+120000).toISOString();
    const second=await create(dateFin);
    const jamaisCommence=await create();
    await db.query("update public.quiz set published=true where id in ($1,$2)",[second,jamaisCommence]);
    const commence=await call("commencer",null,null,second);
    assert.equal(Date.parse(commence.echeance),Date.parse(dateFin));
    await call("sauver",commence.questions[0].id,0,second);
    await db.query("update public.quiz_chrono_sessions set echeance=clock_timestamp()-interval '1 second' where quiz_id=$1",[second]);
    assert.equal((await db.query<{n:number}>("select public.quiz_chrono_cloturer() n")).rows[0].n,1);
    assert.equal((await db.query<{n:number}>("select public.quiz_chrono_cloturer() n")).rows[0].n,0);
    const ferme=await call("sauver",commence.questions[1].id,"Yamoussoukro",second);
    assert.equal(ferme.statut,"termine");
    assert.deepEqual((await db.query("select score::float,total::float from public.quiz_attempts where id=$1",[ferme.resultat])).rows,[{score:4,total:10}]);
    assert.deepEqual((await db.query("select id from public.quiz_attempts where quiz_id=$1",[jamaisCommence])).rows,[]);
  } finally { await db.close(); }
});
