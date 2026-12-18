import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(new URL("../supabase/migrations/20270308_tuteur_adultes_offres.sql",import.meta.url),"utf8");
const athenaMineurs = readFileSync(new URL("../supabase/migrations/20270310_athena_mineurs.sql",import.meta.url),"utf8");
const fondation = readFileSync(new URL("../supabase/migrations/20270101_lei_intelligence_fondation.sql",import.meta.url),"utf8");
const U = "00000000-0000-4000-8000-000000000001";
const fixture = `
create role anon; create role authenticated; create role service_role;
create type access_tier as enum ('gratuit','standard','premium');
create table profiles(id uuid primary key,role text,level_id integer,birth_date date,adult_verified_at timestamptz,tier access_tier);
insert into profiles values ('${U}','student',3,current_date-interval '19 years',now(),'gratuit');
create function current_tier(u uuid) returns access_tier language sql stable as $$select tier from public.profiles where id=u$$;
create function profile_is_adult(u uuid) returns boolean language sql stable as $$select exists(select 1 from public.profiles where id=u and level_id=12 and birth_date<=current_date-interval '18 years' and adult_verified_at is not null)$$;
create function ai_has_parental_consent(uuid) returns boolean language sql as $$select false$$;
create function ai_school_wallet(uuid) returns table(plafond int,solde int) language sql as $$select 2000,2000$$;
create table chapters(id integer primary key,level_id integer,subject_id integer,validated_at timestamptz);
insert into chapters values (1,3,11,now()),(2,3,12,now()),(3,4,11,now()),(4,3,11,null),(5,3,13,now());
create table level_subjects(level_id integer,subject_id integer);
insert into level_subjects values (3,11),(3,12),(4,11);
create table special_abonnements(client_id uuid,level_id integer,subject_id integer,parcours text,annule_le timestamptz,debut timestamptz,fin timestamptz,niveau text);
create table ai_models(id text primary key, enabled boolean, minors_verified boolean, context_length int, max_input_tokens int,input_usd_per_m numeric,output_usd_per_m numeric);
insert into ai_models values ('adulte',true,false,10000,5000,1,1),('verifie',true,true,10000,5000,1,1);
create table ai_agents(id text primary key,enabled boolean,department text,for_students boolean,envelope text,primary_model text,fallback_model text,min_tier access_tier,max_output_tokens int,daily_limit_usd numeric);
insert into ai_agents values ('athena',true,'pedagogie',true,'pedagogie',null,null,'gratuit',4000,5),
('newton',true,'pedagogie',true,'pedagogie',null,null,'standard',4000,5),
('victor',true,'concours',true,'pedagogie',null,null,'gratuit',4000,5);
create table ai_tier_models(tier access_tier,primary_model text,fallback_model text);
insert into ai_tier_models values ('gratuit','adulte','verifie'),('standard','adulte','verifie'),('premium','adulte','verifie');
create table ai_budgets(envelope text,cap_usd numeric);
insert into ai_budgets values ('pedagogie',25);
create table ai_budget_control(singleton boolean,paid_enabled boolean,parental_consent_required boolean,safety_factor numeric,max_request_usd numeric,credit_usd numeric,reserve_usd numeric,user_daily_usd numeric);
insert into ai_budget_control values(true,true,false,1,3,25,1,3);
create table tier_limits(tier access_tier,ai_questions_per_day integer);
insert into tier_limits values ('gratuit',3),('standard',30),('premium',100);
create table ai_usage(id uuid default gen_random_uuid(),agent_id text,model_id text,envelope text,user_id uuid,purpose text,reserved_usd numeric,school_wallet_reservation bigint,status text default 'reserved',error_code text,created_at timestamptz default now(),cost_usd numeric);
`;
type D = PGlite;
const cmd=(db:D, sql:string)=>db.exec(sql);
async function one(db:D,sql:string) { const {rows}=await db.query(sql); return rows[0] as Record<string,unknown>; }
const route=(db:D,chapter:number|null)=>one(db,`select * from public.ai_school_model_route('${U}',${chapter??"null"})`);
async function reserve(db:D,agent:string,model:string,chapter:number|null,purpose="reponse"){
  const r=await one(db,`select * from public.ai_reserve_budget('${agent}','${model}','${U}',20,20,'${purpose}',${chapter??"null"})`);
  return r.status;
}
const prep=async()=>{const d=new PGlite();await cmd(d,fixture);await cmd(d,migration);return d;};

test("adultes scolaires de toutes classes : payé et vérifié, sans changer les concours", async () => {
 const d=await prep();
 try{
  assert.equal((await route(d,1)).adult_allowed,false);
  assert.equal(await reserve(d,"athena","adulte",1,"controle"),"modele_interdit");
  assert.equal(await reserve(d,"athena","verifie",1),"ok");
  await cmd(d,`update profiles set tier='standard'`);
  assert.equal((await route(d,null)).adult_allowed,true);
  assert.equal(await reserve(d,"athena","adulte",1),"ok");
  assert.equal(await reserve(d,"victor","adulte",1),"modele_mineurs");
  await cmd(d,`update profiles set level_id=12`);
  assert.equal(await reserve(d,"victor","adulte",1),"ok");
  await cmd(d,`update profiles set tier='premium',level_id=3,adult_verified_at=null`);
  assert.equal(await reserve(d,"athena","adulte",1),"modele_interdit");
  await cmd(d,`update profiles set birth_date=current_date-interval '17 years',adult_verified_at=now()`);
  assert.equal(await reserve(d,"athena","adulte",1),"modele_interdit");
  assert.equal((await one(d,`select ai_admin_set_student_adult('${U}',true) as ok`)).ok,false);
  await cmd(d,`update profiles set birth_date=current_date-interval '19 years'`);
  assert.equal(await reserve(d,"athena","adulte",1),"modele_interdit");
  assert.equal((await one(d,"select has_column_privilege('authenticated','public.profiles','adult_verified_at','UPDATE') as ok")).ok,false);
  assert.equal((await one(d,"select has_function_privilege('authenticated','public.ai_admin_set_student_adult(uuid,boolean)','EXECUTE') as ok")).ok,false);
  assert.equal((await one(d,`select ai_admin_set_student_adult('${U}',true) as ok`)).ok,true);
  assert.equal(await reserve(d,"athena","adulte",1),"ok");
  assert.equal((await one(d,`select ai_admin_set_student_adult('${U}',false) as ok`)).ok,true);
  assert.equal(await reserve(d,"athena","adulte",1),"modele_interdit");
 } finally { await d.close(); }
});

test("LEI Spécial : uniquement matière payée et leçon validée ; expiration et budget bloquent", async () => {
 const d=await prep();
 try{
  await cmd(d,`insert into special_abonnements values ('${U}',3,11,'scolaire',null,now()-interval '1 day',now()+interval '1 day','standard')`);
  assert.equal((await route(d,1)).minimum_tier,"standard");
  assert.equal(await reserve(d,"newton","adulte",1),"ok");
  assert.equal(await reserve(d,"newton","adulte",1,"controle"),"ok");
  for(const id of [null,2,3,4,5]) assert.equal(await reserve(d,"athena","adulte",id,"controle"),"modele_interdit");
  assert.equal((await one(d,`select status from ai_reserve_budget('athena','adulte','${U}',20,20,'reponse')`)).status,"modele_interdit");
  await cmd(d,`update special_abonnements set fin=now()-interval '1 hour'`);
  assert.equal(await reserve(d,"athena","adulte",1),"modele_interdit");
  await cmd(d,`update special_abonnements set fin=now()+interval '1 day'; update ai_budget_control set parental_consent_required=true`);
  assert.equal(await reserve(d,"athena","adulte",1),"ok");
  await cmd(d,`update profiles set adult_verified_at=null`);
  assert.equal(await reserve(d,"athena","verifie",1),"accord_parental");
  await cmd(d,`update ai_budget_control set paid_enabled=false`);
  assert.equal(await reserve(d,"athena","adulte",1),"arret");
  assert.equal((await one(d,`select has_function_privilege('authenticated','public.ai_reserve_budget(text,text,uuid,integer,integer,text,integer)','EXECUTE') as ok`)).ok,false);
 } finally { await d.close(); }
});

test("ATHENA seule : accord parent lié et actif, modèle approuvé et leçon de la classe", async () => {
  const d=await prep();
  const P="00000000-0000-4000-8000-000000000002";
  const Q="00000000-0000-4000-8000-000000000003";
  try {
    await cmd(d,`alter table public.profiles add column parent_id uuid;
      alter table public.ai_budget_control add column consent_version smallint default 1;
      create table public.ai_parental_consents(student_id uuid,parent_id uuid,version smallint,revoked_at timestamptz);
      insert into public.profiles(id,role) values ('${P}','parent'), ('${Q}','parent');
      update public.profiles set birth_date=null, parent_id='${P}', tier='standard' where id='${U}';
      drop function public.ai_has_parental_consent(uuid);`);
    await cmd(d,fondation.slice(fondation.indexOf("create function public.ai_has_parental_consent("),
      fondation.indexOf("create function public.ai_set_parental_consent(")));
    await cmd(d,athenaMineurs);
    // Le contrôle ne contacte jamais le fournisseur sans une réservation autorisée.
    assert.equal((await route(d,1)).fallback_model,null);
    assert.equal(await reserve(d,"athena","verifie",null,"controle"),"accord_parental");
    await cmd(d,`insert into public.ai_parental_consents values ('${U}','${Q}',1,null)`);
    assert.equal(await reserve(d,"athena","verifie",1),"accord_parental");
    await cmd(d,`update public.ai_parental_consents set parent_id='${P}'`);
    assert.equal((await route(d,1)).verified_adult,false);
    assert.equal(await reserve(d,"athena","adulte",1),"modele_interdit");
    assert.equal(await reserve(d,"newton","verifie",1),"agent_inactif");
    assert.equal(await reserve(d,"athena","verifie",null),"perimetre_requis");
    for (const id of [3,4,5]) assert.equal(await reserve(d,"athena","verifie",id),"modele_interdit");
    await cmd(d,"update public.ai_models set minors_verified=false where id='verifie'");
    assert.equal(await reserve(d,"athena","verifie",1),"modele_interdit");
    await cmd(d,"update public.ai_models set minors_verified=true where id='verifie'");
    assert.equal(await reserve(d,"athena","verifie",1),"ok");
    assert.equal(await reserve(d,"victor","verifie",1),"ok"); // Le régime des concours n'est pas retouché.
    await cmd(d,"update public.ai_parental_consents set revoked_at=now()");
    assert.equal(await reserve(d,"athena","verifie",1),"accord_parental");
    assert.equal(await reserve(d,"athena","verifie",null,"controle"),"accord_parental");
  } finally { await d.close(); }
});
