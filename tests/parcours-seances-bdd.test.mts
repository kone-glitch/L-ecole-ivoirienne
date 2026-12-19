import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test,before,after} from "node:test";
import {PGlite} from "@electric-sql/pglite";
const db=new PGlite();
const e="00000000-0000-0000-0000-000000000001", f="00000000-0000-0000-0000-000000000002", autre="00000000-0000-0000-0000-000000000003",
  parent="00000000-0000-0000-0000-000000000004", r="00000000-0000-0000-0000-000000000011", q="00000000-0000-0000-0000-000000000021";
const etat=async(u:string,a:string,s:number|null=null,reponses:unknown=null)=>
  (await db.query<{x:Record<string,any>}>("select parcours_lecon_agir($1,$2,$3,$4,$5) x",[u,r,a,s,reponses===null?null:JSON.stringify(reponses)])).rows[0].x;
const chrono=async(u:string)=>(await db.query<{x:Record<string,unknown>}>("select quiz_chrono($1,$2,'commencer') x",[u,q])).rows[0].x;
before(async()=>{
 await db.exec(`
  create role anon; create role authenticated; create role service_role; create schema auth; create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.eleve',true),'')::uuid $$;
  create table levels(id int primary key,code text); insert into levels values(10,'TLE_D');
  create table subjects(id int primary key,slug text,name text); insert into subjects values(1,'maths','Mathématiques');
  create table level_subjects(level_id int,subject_id int); insert into level_subjects values(10,1);
  create table profiles(id uuid primary key,level_id int,role text,tier text,parent_id uuid);
  insert into profiles values('${e}',10,'student','premium','${parent}'),('${f}',10,'student','standard',null),('${autre}',11,'student','premium',null),('${parent}',10,'parent','premium',null);
  create table resources(id uuid primary key,level_id int,subject_id int,lecon_no int,
    type text,access_tier text,published boolean,publier_le timestamptz,title text);
  insert into resources values('${r}',10,1,3,'cours','premium',true,null,'Leçon test');
  create table quiz(id uuid primary key,level_id int,subject_id int,lecon_no int,
    offre text,published bool,chrono_secondes int,giga bool,duree_minutes int);
  insert into quiz values('${q}',10,1,3,'premium',true,600,false,null);
  create table quiz_questions(quiz_id uuid,published bool);
  insert into quiz_questions select '${q}',true from generate_series(1,10);
  create table quiz_attempts(id uuid default gen_random_uuid(),student_id uuid,quiz_id uuid,score numeric,total numeric,created_at timestamptz default now(),quiz_title text,examen boolean,subject_id int,visible_le timestamptz);
  create function current_tier(uuid) returns text language sql as 'select tier from public.profiles where id=$1';
  create function examen_autorise(uuid,int,text) returns bool language sql as 'select public.current_tier($1)=$3';
  create function bibliotheque_decouverte_pour(uuid,uuid) returns table(id uuid) language sql as 'select null::uuid where false';
  create function quiz_chrono(uuid,uuid,text,uuid default null,jsonb default null) returns jsonb language sql
    as 'select jsonb_build_object(''statut'',''chrono_actif'')';
 `);
 await db.exec(readFileSync(new URL("../supabase/migrations/20270317_parcours_seances.sql",import.meta.url),"utf8"));
 await db.exec(readFileSync(new URL("../supabase/migrations/20270318_carnet_parcours_lecons.sql",import.meta.url),"utf8"));
 await db.query("insert into parcours_lecons values ($1,$2,now()-interval '49 hours',$3,$4,$5)",[r,q,"Première séance privée, texte de test.","Deuxième séance privée, texte de test.","Troisième séance privée, texte de test."]);
 await db.query("insert into parcours_lecons_devoirs(ressource_id,questions) values ($1,$2)",[r,JSON.stringify([{question:"2 + 2 ?",choices:["3","4"],bonne:1,points:2,corrige:"Deux plus deux font quatre."}])]);
});
after(async()=>await db.close());

test("accès, ouverture et reprise serveur ; un lien direct ne déclenche pas le quiz",async()=>{
 assert.equal((await etat(f,"lire")).statut,"indisponible");
 assert.equal((await etat(autre,"lire")).statut,"indisponible");
 assert.equal((await chrono(e)).statut,"indisponible");
 const t=await etat(e,"ouvrir",1);
 assert.match(t.texte,/Première/);
 assert.equal((await etat(e,"ouvrir",1)).ouvertures[0],t.ouvertures[0]);
 assert.equal((await etat(e,"ouvrir",2)).statut,"bloque");
 await db.query("update parcours_lecons_progression set ouverture_1=now()-interval '20 minutes' where eleve_id=$1",[e]);
 assert.match((await etat(e,"ouvrir",2)).texte,/Deuxième/);
 assert.equal((await etat(e,"ouvrir",3)).statut,"bloque");
 await db.query("update parcours_lecons_progression set ouverture_2=now()-interval '20 minutes' where eleve_id=$1",[e]);
 assert.match((await etat(e,"ouvrir",3)).texte,/Troisième/);
 assert.equal((await chrono(e)).statut,"indisponible");
 assert.equal((await etat(e,"finir")).quiz,q);
 assert.equal((await chrono(e)).statut,"chrono_actif");
});
test("devoir Premium après 48 h, corrigé caché puis note idempotente",async()=>{
 await db.query("update parcours_lecons set publication_effective=now()-interval '47 hours' where ressource_id=$1",[r]);
 assert.equal((await etat(e,"lire")).devoir,null);
 assert.equal((await etat(e,"rendre",null,{q1:1})).statut,"bloque");
 await db.query("update parcours_lecons set publication_effective=now()-interval '48 hours' where ressource_id=$1",[r]);
 const p=await etat(e,"lire");
 assert.equal(p.devoir.questions[0].bonne,undefined);
 assert.equal(p.devoir.resultat,null);
 const rendu=await etat(e,"rendre",null,{q1:1});
 assert.equal(rendu.devoir.resultat.note,20);
 assert.equal(rendu.devoir.resultat.details[0].bonne,1);
 assert.equal((await etat(e,"rendre",null,{q1:0})).devoir.resultat.note,20);
 assert.equal((await db.query("select * from parcours_lecons_devoirs_rendus")).rows.length,1);
});

test("carnet : dernière note par quiz, devoir isolé et parent rattaché seulement",async()=>{
  const l=async(u:string)=>{
    await db.query("select set_config('app.eleve',$1,false)",[u]);
    return (await db.query<{type:string,points:string}>("select * from carnet_parcours_notes($1) order by type",[e])).rows;
  };
  await db.query("insert into quiz_attempts(student_id,quiz_id,score,total,created_at,quiz_title,examen,subject_id) values ($1,$2,4,10,now()-interval '1 minute','Fictif',false,1),($1,$2,7,10,now(),'Fictif',false,1)",[e,q]);
  await db.query("insert into quiz_attempts(student_id,quiz_id,score,total,created_at,quiz_title,examen,subject_id,visible_le) values ($1,$2,18,20,now(),'Examen sous embargo',true,1,now()+interval '1 hour')",[e,autre]);
  const attendu=[["devoir",20],["quiz",7]];
  for(const u of [e,parent]) assert.deepEqual((await l(u)).map(n=>[n.type,Number(n.points)]),attendu);
  for(const u of [f,autre]) assert.deepEqual(await l(u),[]);
});
