import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const el="10000000-0000-0000-0000-000000000003";
const autre="10000000-0000-0000-0000-000000000004";
const sujet="Exercice 1 : calcule et justifie les fractions ; Exercice 2 : prouve l’alignement ; Exercice 3 : résous le problème et vérifie le calcul final.";
const migration=readFileSync(new URL("../supabase/migrations/20270304_examens_blancs_rediges.sql",import.meta.url),"utf8");

test("un écrit privé est repris sans redémarrage et n'est noté qu'après fermeture", async()=>{
  const db=new PGlite();
  try {
    await db.exec(
      "create role authenticated; create role anon; create role service_role; "+
      "create type public.access_tier as enum('gratuit','standard','premium'); "+
      "create table public.level_subjects(level_id int,subject_id int); insert into public.level_subjects values(1,2); "+
      "create table public.profiles(id uuid primary key,role text,level_id int); "+
      "insert into public.profiles values ('"+el+"','student',1),('"+autre+"','student',2); "+
      "create table public.quiz(id uuid primary key default gen_random_uuid(),title text,level_id int,subject_id int,duree_minutes int,giga bool,offre public.access_tier,published bool,ouvre_le timestamptz,ferme_le timestamptz,communique text,updated_at timestamptz); "+
      "create table public.quiz_attempts(id uuid primary key default gen_random_uuid(),student_id uuid,quiz_id uuid,quiz_title text,subject_id int,score numeric,total numeric,examen bool,created_at timestamptz,duree_secondes int,visible_le timestamptz); "+
      "create function public.examen_autorise(uuid,int,public.access_tier) returns bool language sql as 'select true';"
    );
    await db.exec(migration);
    const scalar=async(sql:string,p:unknown[]=[])=>(await db.query<{v:unknown}>(sql,p)).rows[0]?.v;
    const id=await scalar("select public.examen_redige_creer('Examen blanc',1,2,5,'standard',$1) v",[sujet]);
    assert.equal(typeof id,"string");
    assert.equal(await scalar("select published v from public.quiz where id=$1",[id]),false);
    assert.equal(await scalar("select public.examen_redige_commencer($1,$2) v",[el,id]),null);
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select sujet from public.examens_rediges"));
    await assert.rejects(db.query("select public.examen_redige_acces($1,$2)",[el,id]));
    await db.exec("reset role");
    assert.equal(await scalar("select public.examen_redige_lancer($1,now()-interval '1 minute',now()+interval '10 minutes','Annonce') v",[id]),true);
    assert.equal(await scalar("select public.examen_redige_commencer($1,$2) v",[autre,id]),null);
    const copie=await scalar("select public.examen_redige_commencer($1,$2) v",[el,id]);
    assert.equal(typeof copie,"string");
    assert.equal(await scalar("select public.examen_redige_commencer($1,$2) v",[el,id]),copie);
    assert.equal(await scalar("select sujet v from public.examens_rediges_copies where id=$1",[copie]),sujet);
    assert.equal(await scalar("select public.examen_redige_sauver($1,$2,0,'Première démarche',false) v",[autre,copie]),"introuvable");
    assert.equal(await scalar("select public.examen_redige_sauver($1,$2,0,'Première démarche',false) v",[el,copie]),"ok");
    assert.equal(await scalar("select public.examen_redige_sauver($1,$2,0,'Écriture périmée',false) v",[el,copie]),"conflit");
    assert.equal(await scalar("select public.examen_redige_noter($1,12.5) v",[copie]),null);
    await db.query("update public.examens_rediges_copies set expire_le=now()-interval '1 second', visible_le=now()-interval '1 second' where id=$1",[copie]);
    assert.equal(await scalar("select public.examen_redige_sauver($1,$2,1,'Écriture tardive',true) v",[el,copie]),"rendu");
    const note=await scalar("select public.examen_redige_noter($1,12.5) v",[copie]);
    assert.equal(typeof note,"string");
    assert.equal(await scalar("select public.examen_redige_noter($1,13) v",[copie]),note);
    assert.equal(await scalar("select total::text v from public.quiz_attempts where id=$1",[note]),"20");
    assert.equal(await scalar("select score::text v from public.quiz_attempts where id=$1",[note]),"13");
    assert.equal(await scalar("select copie v from public.examens_rediges_copies where id=$1",[copie]),"Première démarche");
  } finally { await db.close(); }
});
