import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";

test("trois matières, quatre positions, contenus verrouillés et payants exclus", async () => {
  const db=new PGlite();
  try {
    await db.exec(`
      create role authenticated; create role anon; create role service_role;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as 'select ''00000000-0000-0000-0000-000000000010''::uuid';
      create type access_tier as enum ('gratuit','standard','premium');
      create function current_tier(p uuid) returns access_tier language sql stable as 'select ''gratuit''::public.access_tier';
      create table levels(id int primary key, code text);
      create table profiles(id uuid primary key, role text, level_id int);
      create table subjects(id int primary key, name text, slug text);
      create table level_subjects(level_id int,subject_id int);
      create table ordre_lecons(level_id int,subject_id int,lecon_no int,position int);
      create table resources(id uuid primary key,title text,body text,level_id int,subject_id int,lecon_no int,published boolean,publier_le timestamptz,access_tier access_tier,type text);
      insert into levels values (1,'TLE_A'),(2,'TLE_A2');
      insert into profiles values('00000000-0000-0000-0000-000000000010','student',1);
      insert into subjects values(1,'Allemand','allemand'),(2,'Espagnol','espagnol'),(3,'Maths','maths'),(4,'Français','francais'),(5,'Philo','philo'),(6,'Histoire','histoire');
      insert into level_subjects select 1,id from subjects;
      insert into level_subjects select 2,id from subjects;
      insert into ordre_lecons select 1,id,7,1 from subjects;
      insert into ordre_lecons select 1,id,1,7 from subjects;
      insert into ordre_lecons select 1,id,n,n from subjects cross join generate_series(2,6)n;
      insert into resources
      select md5(s::text || ':' || n::text)::uuid, 'Leçon '||n, 'texte',1,s,n,true,null,'gratuit','cours'
      from generate_series(1,6)s cross join generate_series(1,7)n;
      insert into resources values(md5('autre-classe')::uuid,'Autre classe','confidentiel',2,3,1,true,null,'gratuit','cours');
    `);
    await db.exec(readFileSync(new URL("../supabase/migrations/20270314_decouverte_quatre_lecons.sql",import.meta.url),"utf8"));
    const l=(await db.query<{id:string; titre:string; matiere:string; body:string|null}>("select * from bibliotheque_decouverte()")).rows;
    assert.equal(l.length,12);
    assert.equal(new Set(l.map((c)=>c.matiere)).size,3);
    const acquis=(await db.query<{id:string}>("select a.ressource_id::text id from bibliotheque_decouverte_acquis a join subjects s on s.id=a.subject_id where a.level_id=1 and s.slug!='espagnol'")).rows;
    assert.ok(acquis.length>=2);
    for(const a of acquis) assert.ok(l.some(c=>c.id===a.id), "conserve la fiche auparavant gratuite malgré sa position historique");
    for (const matiere of new Set(l.map((c)=>c.matiere))) {
      const visibles=l.filter((a)=>a.matiere===matiere);
      assert.deepEqual(visibles.slice(0,3).map((a)=>a.titre),["Leçon 7","Leçon 2","Leçon 3"]);
      assert.ok(["Leçon 1","Leçon 4"].includes(visibles[3].titre));
    }
    assert.ok(l.every((a)=>a.body===null && a.matiere!=="Espagnol"));
    const id=l[0].id;
    assert.equal((await db.query("select * from bibliotheque_decouverte($1::uuid)",[id])).rows.length,1);
    assert.equal((await db.query("select * from bibliotheque_decouverte(md5('autre-classe')::uuid)")).rows.length,0);
    await db.query("update resources set published=false where id=$1::uuid",[id]);
    assert.equal((await db.query("select * from bibliotheque_decouverte($1::uuid)",[id])).rows.length,0);
    await db.query("update resources set published=true,access_tier='premium' where id=$1::uuid",[id]);
    assert.equal((await db.query("select * from bibliotheque_decouverte($1::uuid)",[id])).rows.length,0);
    assert.ok((await db.query("select * from bibliotheque_decouverte()")).rows.length<=12);
  } finally { await db.close(); }
});
