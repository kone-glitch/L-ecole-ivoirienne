import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
test("les quatre rangs s’ouvrent uniquement dans la bonne classe, sans avance ni fuite de variante",async (t)=>{
 const db=new PGlite(); t.after(()=>db.close());
 await db.exec(`
 create role anon; create role authenticated; create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('fixture.user',true),'')::uuid$$;
 create type access_tier as enum ('gratuit','standard','premium');
 create table profiles(id uuid,level_id integer,role text,tier access_tier);
 create function current_tier(p_id uuid) returns access_tier language sql stable as $$select tier from public.profiles where id=p_id$$;
 create table levels(id integer,is_open boolean);
 create table level_subjects(level_id integer,subject_id integer);
 create table subjects(id integer,name text);
 create table ordre_lecons(level_id integer,subject_id integer,lecon_no integer,position integer);
 create table resources(id uuid,level_id integer,subject_id integer,lecon_no integer,title text,body text,type text,published boolean,publier_le timestamptz,access_tier access_tier);
 insert into levels values(1,true),(2,false),(3,true);
 insert into subjects values(1,'Mathématiques'),(2,'Autre');
 insert into level_subjects values(1,1),(2,1),(3,1);
 insert into profiles values('${id(1)}',1,'student','gratuit'),('${id(2)}',1,'parent','gratuit'),('${id(3)}',2,'student','gratuit'),('${id(4)}',1,'student','standard');
 insert into ordre_lecons values(1,1,11,1),(1,1,7,2),(1,1,9,3),(1,1,2,4),(1,1,1,5),(1,2,1,1),(3,1,11,1);
 insert into resources values
 ('${id(10)}',1,1,11,'Cours clair 1','Le cours','cours',true,null,'gratuit'),
 ('${id(11)}',1,1,7,'Titre seul','  ','cours',true,null,'gratuit'),
 ('${id(12)}',1,1,7,'Payant','Premium','cours',true,null,'premium'),
 ('${id(13)}',1,1,9,'Programmé','Cours','cours',true,'2099-01-01','gratuit'),
 ('${id(14)}',1,1,2,'Cours clair 4','Autre cours','cours',true,null,'gratuit'),
 ('${id(15)}',1,1,1,'Rang 5','Cours','cours',true,null,'gratuit'),
 ('${id(16)}',1,2,1,'Matière non rattachée','Autre','cours',true,null,'gratuit'),
 ('${id(17)}',3,1,11,'Autre classe','Autre','cours',true,null,'gratuit'),
 ('${id(18)}',1,1,11,'Exercice','Exercice','exercice',true,null,'gratuit');
 `);
 await db.exec(readFileSync(new URL("../supabase/migrations/20270227_decouverte_quatre_lecons.sql",import.meta.url),"utf8"));
 const connexion=(n:number)=>db.exec(`reset role; select set_config('fixture.user','${id(n)}',false); set role authenticated;`);
 await connexion(1);
 const liste=await db.query<{id:string;body:string|null}>("select * from bibliotheque_decouverte()");
 assert.deepEqual(liste.rows.map(x=>x.id),[id(10),id(14)]);
 assert.ok(liste.rows.every(x=>x.body===null));
 assert.equal((await db.query<{body:string}>("select * from bibliotheque_decouverte($1)",[id(10)])).rows[0]?.body,"Le cours");
 for(let i=11;i<=18;i++) if(i!==14) assert.deepEqual((await db.query("select * from bibliotheque_decouverte($1)",[id(i)])).rows,[]);
 for(const n of [2,3,4]){await connexion(n);assert.deepEqual((await db.query("select * from bibliotheque_decouverte()")).rows,[]);}
 await db.exec("reset role;set role anon;");
 await assert.rejects(db.query("select * from bibliotheque_decouverte()"),/permission denied/);
});
