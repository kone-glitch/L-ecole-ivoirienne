import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { statutRetrait } from "../lib/parrainage-affichage.ts";

test("une demande garde un même statut de référence dans l’historique", () => {
  assert.equal(statutRetrait("requested").libelle, "En attente");
  assert.equal(statutRetrait("paid").libelle, "Payé");
  assert.equal(statutRetrait("rejected").libelle, "Refusé");
  assert.notEqual(statutRetrait("unknown").libelle, "Payé");
});

test("l’admin principal peut désactiver un opérateur sans modifier les retraits existants", async () => {
  const db = new PGlite();
  const admin = "00000000-0000-0000-0000-000000000001";
  const autre = "00000000-0000-0000-0000-000000000002";
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table profiles(id uuid primary key, role text, parent_id uuid);
      create table platform_admin_control(singleton boolean, primary_admin_id uuid);
      create table referral_config(singleton boolean, retraits_ouverts boolean, min_payout_xof integer,
        max_payout_xof integer, withdrawal_fee_pct numeric, updated_at timestamptz);
      create table referrers(user_id uuid, active boolean, payout_operator text, payout_phone text, payout_name text);
      create table referral_withdrawals(referrer_id uuid, amount_xof integer, fee_pct numeric, fee_xof integer,
        net_xof integer, operator text, phone text, holder_name text, status text default 'requested');
      create table admin_audit_logs(actor_id uuid, action text, resource_type text, result text, details jsonb);
      create function referral_balance(uuid) returns table(balance_xof bigint) as $$select 1000::bigint$$ language sql;
      insert into profiles values ('${admin}','admin',null), ('${autre}','parent',null);
      insert into platform_admin_control values (true,'${admin}');
      insert into referral_config values (true,true,100,500,5,now());
      insert into referrers values ('${autre}',true,'wave','0700000000','Compte test');
      insert into referral_withdrawals(referrer_id,amount_xof,operator) values ('${autre}',150,'wave');
    `);
    await db.exec(readFileSync(new URL("../supabase/migrations/20270306_moyens_retrait_parrainage.sql", import.meta.url), "utf8"));
    const first = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0];
    const set = "select admin_referral_withdrawal_operators($1, $2::text[]) as result";
    const request = "select referral_request_withdrawal($1, 200) as result";
    assert.deepEqual(await first("select withdrawal_operators from referral_config"),
      { withdrawal_operators: ["wave", "orange", "mtn", "moov"] });
    await assert.rejects(first(set, [autre, ["orange"]]), /ACCES_REFUSE/);
    assert.deepEqual(await first(set, [admin, ["autre"]]), { result: "INVALID_OPERATORS" });
    assert.deepEqual(await first(set, [admin, ["orange"]]), { result: "ok" });
    assert.deepEqual(await first(request, [autre]), { result: "OPERATOR_DISABLED" });
    assert.deepEqual(await first("select status, operator from referral_withdrawals"), { status: "requested", operator: "wave" });
    assert.deepEqual(await first(set, [admin, ["wave"]]), { result: "ok" });
    assert.deepEqual(await first(request, [autre]), { result: "ALREADY_OPEN" });
    await db.exec("update referral_withdrawals set status='paid'");
    assert.deepEqual(await first(request, [autre]), { result: "ok" });
    assert.deepEqual(await first("select count(*)::integer as n from admin_audit_logs"), { n: 2 });
    assert.deepEqual(await first("select has_function_privilege('authenticated','admin_referral_withdrawal_operators(uuid,text[])','EXECUTE') as allowed"), { allowed: false });
  } finally {
    await db.close();
  }
});
