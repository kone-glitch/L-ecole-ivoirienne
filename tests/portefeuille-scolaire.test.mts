import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(new URL("../supabase/migrations/20270221_school_token_wallet.sql", import.meta.url), "utf8");
const eleve = "00000000-0000-0000-0000-000000000001";
const autre = "00000000-0000-0000-0000-000000000002";
const fixture = `
create role anon; create role authenticated; create role service_role;
create type public.access_tier as enum ('gratuit', 'standard', 'premium');
create table public.profiles (id uuid primary key, role text, level_id int);
create table public.tier_limits (tier public.access_tier primary key, ai_questions_per_day int);
create table public.ai_global_usage (day date, tier public.access_tier, ai_questions int default 0, primary key(day,tier));
create table public.app_settings (key text primary key, value integer);
create table public.ai_budget_control (singleton boolean primary key, paid_enabled boolean, parental_consent_required boolean,
  max_request_usd numeric, safety_factor numeric, credit_usd numeric, reserve_usd numeric, user_daily_usd numeric);
create table public.ai_agents (id text primary key, enabled boolean, for_students boolean,
  primary_model text, fallback_model text, min_tier public.access_tier, envelope text, daily_limit_usd numeric, max_output_tokens int);
create table public.ai_tier_models (tier public.access_tier, primary_model text, fallback_model text);
create table public.ai_models (id text primary key, enabled boolean, minors_verified boolean,
  context_length int, max_input_tokens int, input_usd_per_m numeric, output_usd_per_m numeric);
create table public.ai_usage (id uuid default gen_random_uuid() primary key, agent_id text, model_id text, envelope text, user_id uuid,
  purpose text, status text default 'reserved', input_tokens int, output_tokens int, created_at timestamptz default now(),
  reserved_usd numeric, cost_usd numeric, error_code text);
create table public.ai_budgets (envelope text, cap_usd numeric);
create function public.current_tier(uuid) returns public.access_tier language sql as $$ select 'gratuit'::public.access_tier $$;
create function public.questions_compteur(uuid) returns public.access_tier language sql as $$ select 'gratuit'::public.access_tier $$;
create function public.profile_is_adult(uuid) returns boolean language sql as $$ select false $$;
create function public.ai_has_parental_consent(uuid) returns boolean language sql as $$ select false $$;

insert into public.profiles values ('${eleve}','student',1),('${autre}','student',1);
insert into public.tier_limits values ('gratuit', 1);
insert into public.app_settings values ('free_ai_global_daily_cap', 1);
insert into public.ai_budget_control values (true, true, false, 1, 1, 100, 1, 20);
insert into public.ai_agents values ('athena',true,true,null,null,'gratuit','pedagogie',20,100),
 ('concours',true,true,null,null,'gratuit','concours',20,100);
insert into public.ai_budgets values ('pedagogie',50), ('concours',30);
insert into public.ai_tier_models values ('gratuit','test',null);
insert into public.ai_models values ('test',true,true,10000,9000,1,1);
`;

test("portefeuille quotidien : bascule, réservations, débits, remboursements et protections", async () => {
  const db = new PGlite();
  try {
    await db.exec(fixture);
    await db.exec(migration);
    const wallet = async (u = eleve) => (await db.query<{ plafond: number | null; solde: number | null; consommes: number }>(
      "select plafond::int, solde::int, consommes::int from public.ai_school_wallet($1)", [u])).rows[0];
    const reserve = async (agent = "athena", purpose = "reponse") => (await db.query<{ status: string; usage_id: string }>(
      "select * from public.ai_reserve_budget($1,'test',$2,50,50,$3)", [agent, eleve, purpose])).rows[0];
    assert.deepEqual(await wallet(), { plafond: null, solde: null, consommes: 0 });
    const historique = await reserve();
    assert.equal(historique.status, "ok");
    assert.equal((await reserve()).status, "quota_abonnement");
    await db.exec("update public.tier_limits set school_tokens_per_day=180");
    assert.deepEqual(await wallet(), { plafond: 180, solde: 180, consommes: 0 });
    const achats = await Promise.all([reserve(), reserve()]);
    assert.deepEqual(achats.map(a => a.status).sort(), ["ok", "quota_portefeuille"]);
    const id = achats.find(a => a.status === "ok")!.usage_id;
    assert.equal((await wallet()).solde, 80);
    await db.query("update public.ai_usage set status='settled', input_tokens=20, output_tokens=8 where id=$1", [id]);
    assert.deepEqual(await wallet(), { plafond: 180, solde: 152, consommes: 28 });
    assert.equal((await reserve("athena", "controle")).status, "ok");
    assert.equal((await reserve("concours")).status, "quota_abonnement");
    assert.equal((await wallet(autre)).solde, 180);
    await db.query("select public.refund_school_wallet_reply($1,$2)", [autre,id]);
    assert.equal((await wallet()).solde, 152);
    await db.query("select public.refund_school_wallet_reply($1,$2)", [eleve,id]);
    assert.equal((await wallet()).solde, 180);

    const expire = await reserve();
    assert.equal(expire.status, "ok");
    await db.query("update public.ai_usage set created_at=now()-interval '1 day' where id=$1", [expire.usage_id]);
    assert.equal((await wallet()).solde, 180);
    const commun = async () => (await db.query<{ statut: string }>("select public.consume_school_wallet_exchange($1) as statut", [eleve])).rows[0].statut;
    assert.equal(await commun(), "ok");
    assert.equal(await commun(), "global_limit");

    await db.exec("update public.ai_models set minors_verified=false");
    assert.equal((await reserve()).status, "modele_mineurs");
    await db.exec("update public.ai_models set minors_verified=true; update public.ai_budget_control set parental_consent_required=true");
    assert.equal((await reserve()).status, "accord_parental");
    await db.exec("update public.ai_budget_control set parental_consent_required=false, paid_enabled=false");
    assert.equal((await reserve()).status, "arret");

    await db.exec("set role authenticated");
    await assert.rejects(wallet(), /permission denied/);
    await db.exec("reset role; set role service_role");
    assert.equal((await wallet()).solde, 180);
  } finally {
    await db.close();
  }
});

test("salutations locales : débit isolé, limite partagée, renouvellement et absence de coût", async () => {
  const db = new PGlite();
  try {
    await db.exec(fixture);
    await db.exec(migration);
    await db.exec(readFileSync(new URL("../supabase/migrations/20270223_school_courtesy_tokens.sql", import.meta.url), "utf8"));
    const wallet = async (u = eleve) => (await db.query<{ plafond: number | null; solde: number | null; consommes: number }>(
      "select plafond::int, solde::int, consommes::int from public.ai_school_wallet($1)", [u])).rows[0];
    const payer = async (jetons: number | null, u = eleve) => (await db.query<{ statut: string }>(
      "select public.consume_school_courtesy_tokens($1,$2) as statut", [u,jetons])).rows[0].statut;
    assert.equal(await payer(12), "legacy");
    await db.exec("update public.tier_limits set school_tokens_per_day=25; update public.ai_budget_control set paid_enabled=false");
    assert.equal(await payer(null), "invalid");
    assert.equal(await payer(-1), "invalid");
    assert.equal(await payer(257), "invalid");
    assert.deepEqual((await Promise.all([payer(14),payer(14)])).sort(), ["limit","ok"]);
    assert.deepEqual(await wallet(), { plafond: 25, solde: 11, consommes: 14 });
    assert.deepEqual(await wallet(autre), { plafond: 25, solde: 25, consommes: 0 });
    assert.equal((await db.query<{ n: number }>("select count(*)::int as n from public.ai_usage")).rows[0].n, 0);
    await db.exec("update public.ai_budget_control set paid_enabled=true");
    const reserve = async () => (await db.query<{ status: string; usage_id: string }>(
      "select * from public.ai_reserve_budget('athena','test',$1,6,6,'reponse')", [eleve])).rows[0];
    assert.equal((await reserve()).status, "quota_portefeuille");
    await db.exec("update public.ai_school_courtesy_usage set jour=jour-1");
    assert.deepEqual(await wallet(), { plafond: 25, solde: 25, consommes: 0 });
    const r = await reserve();
    assert.equal(r.status, "ok");
    assert.equal(await payer(14), "limit");
    await db.query("update public.ai_usage set status='settled', input_tokens=5, output_tokens=4 where id=$1", [r.usage_id]);
    assert.equal(await payer(14), "ok");
    assert.deepEqual(await wallet(), { plafond: 25, solde: 2, consommes: 23 });
    await db.exec("set role authenticated");
    await assert.rejects(payer(1), /permission denied/);
    await assert.rejects(db.exec("select * from public.ai_school_courtesy_usage"), /permission denied/);
    await db.exec("reset role; set role service_role");
    assert.equal(await payer(2), "ok");
    assert.equal(await payer(1), "limit");
  } finally {
    await db.close();
  }
});
