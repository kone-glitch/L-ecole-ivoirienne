import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

test("une confirmation crédite le parrain une seule fois selon les règles existantes", async () => {
  const migration = readFileSync(new URL("../supabase/migrations/20270109_recompenses_special.sql", import.meta.url), "utf8");
  const debut = migration.indexOf("create or replace function public.referral_on_payment_success()");
  const fin = migration.indexOf("$function$;", debut) + "$function$;".length;
  assert.ok(debut >= 0 && fin > debut);
  const db = new PGlite();
  try {
    await db.exec([
      "create table profiles (id uuid primary key, parent_id uuid, referred_by uuid);",
      "create table referrers (user_id uuid primary key, active boolean, custom_pct numeric);",
      "create table referral_config (singleton boolean, enabled boolean, hold_days integer, premier_paiement_seulement boolean, max_commission_xof integer);",
      "create table referral_settings (tier text, eligible boolean, promo_debut date, promo_fin date, promo_pct numeric, commission_fixed_xof integer, commission_pct numeric);",
      "create table plans (id integer primary key, tier text);",
      "create table payments (id uuid primary key, parent_id uuid, student_id uuid, plan_id integer, provider text, status text, amount_xof integer, special boolean default false);",
      "create table referral_refus (payment_id uuid primary key, referrer_id uuid, motif text);",
      "create table referral_commissions (payment_id uuid primary key, referrer_id uuid, referred_id uuid, base_xof integer, amount_xof integer, available_at timestamptz, status text default 'valid');",
      "insert into referral_config values (true, true, 0, false, null);",
      "insert into referral_settings values ('standard', true, null, null, null, 0, 15);",
      "insert into plans values (1, 'standard');",
      "insert into profiles values ('00000000-0000-4000-8000-000000000001', null, null), ('00000000-0000-4000-8000-000000000002', null, null), ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001');",
      "insert into referrers values ('00000000-0000-4000-8000-000000000001', true, null);"
    ].join("\n"));
    await db.exec(migration.slice(debut, fin));
    await db.exec([
      "create trigger payments_referral_commission after insert or update of status on payments for each row execute function public.referral_on_payment_success();",
      "insert into payments values ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003', 1, 'saspay', 'pending', 1000, false);"
    ].join("\n"));
    const count = async () => Number((await db.query("select count(*) as n from referral_commissions")).rows[0].n);
    assert.equal(await count(), 0);
    await db.exec("update payments set status = 'success'");
    assert.equal(await count(), 1);
    const ligne = (await db.query("select amount_xof, referrer_id from referral_commissions")).rows[0];
    assert.equal(ligne.amount_xof, 150);
    assert.equal(ligne.referrer_id, "00000000-0000-4000-8000-000000000001");
    await db.exec("update payments set status = 'success'");
    assert.equal(await count(), 1);
  } finally { await db.close(); }
});
