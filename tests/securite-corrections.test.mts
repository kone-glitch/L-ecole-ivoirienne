import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = (name: string) => readFileSync(new URL("../supabase/migrations/" + name, import.meta.url), "utf8");
const admin = "00000000-0000-4000-8000-000000000001";
const parent = "00000000-0000-4000-8000-000000000002";
const student = "00000000-0000-4000-8000-000000000003";
const payment = "00000000-0000-4000-8000-000000000004";

test("Sécurité des opérations atomiques, paiements et journal de parrainage", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table profiles (id uuid primary key, role text, parent_id uuid, family_code text,
        full_name text, username text, level_id integer);
      create table subscriptions (parent_id uuid, tier text, status text, starts_at timestamptz, ends_at timestamptz, student_id uuid);
      create table tier_limits (tier text, max_children integer);
      create table family_link_attempts (id bigint generated always as identity, parent_id uuid,
        success boolean, created_at timestamptz default now());
      create table site_reviews (rating integer, message text, display_name text, email text,
        status text, sender_hash text, created_at timestamptz default now());
      create table payments (id uuid primary key, provider text, provider_ref text, amount_xof integer,
        payment_method text, status text, student_id uuid);
      create function activate_subscription(uuid) returns text language plpgsql as $$
        begin update payments set status = 'success' where id = $1; return 'active'; end; $$;
      create function activate_subscription_for_student(uuid, uuid) returns text language sql as $$
        select activate_subscription($1); $$;
      create table platform_admin_control (singleton boolean primary key, primary_admin_id uuid);
      create table admin_members (user_id uuid, active boolean, permissions text[]);
      create table admin_audit_logs (actor_id uuid, action text, resource_type text, resource_id text,
        result text, details jsonb);
      create table referral_config (singleton boolean primary key, enabled boolean, hold_days integer,
        min_payout_xof integer, withdrawal_fee_pct numeric, updated_at timestamptz,
        max_payout_xof integer, max_commission_xof integer, premier_paiement_seulement boolean,
        retraits_ouverts boolean);
      create table referral_settings (tier text primary key, commission_pct numeric,
        commission_fixed_xof integer, invitee_discount_pct numeric, updated_at timestamptz,
        eligible boolean, promo_pct numeric, promo_debut date, promo_fin date);
      create table referrers (user_id uuid primary key, custom_pct numeric, active boolean,
        payout_operator text, payout_phone text, payout_name text);
      create table referral_commissions (id bigint primary key, status text);
      create function referral_process_withdrawal(bigint, uuid, boolean, text) returns text
        language sql as $$ select 'ok'::text; $$;
      insert into profiles (id, role, full_name, family_code) values
        ('${admin}', 'admin', 'Admin', null), ('${parent}', 'parent', 'Parent', null),
        ('${student}', 'student', 'Élève', 'ABC234');
      insert into platform_admin_control values (true, '${admin}');
      insert into tier_limits values ('gratuit', 1);
      insert into referral_config (singleton, enabled, hold_days, min_payout_xof, withdrawal_fee_pct, updated_at)
        values (true, false, 7, 2000, 0, now());
      insert into referral_settings (tier) values ('special');
      insert into referrers values ('${parent}', null, true, null, null, null);
      insert into payments values ('${payment}', 'jeko', 'lien:123', 1000, 'mobile', 'pending', null);
    `);
    await db.exec(migration("20270102_operations_atomiques.sql"));
    await db.exec(migration("20270206_codes_famille_securises.sql"));
    await db.exec(migration("20270205_securite_paiements_audit.sql"));
    const scalar = async (sql: string) => Object.values((await db.query(sql)).rows[0] as object)[0];

    assert.equal(await scalar("select public.enregistrer_avis(5, 'Avis de test valide', null, null, 'hash', 1, 2)"), "ok");
    assert.equal(await scalar("select public.enregistrer_avis(5, 'Avis de test valide', null, null, 'hash', 1, 2)"), "limite");
    assert.equal(await scalar(`select public.reserver_petit_mot('${student}', 1)`), true);
    assert.equal(await scalar(`select public.reserver_petit_mot('${student}', 1)`), false);
    await assert.rejects(db.exec(`select statut from public.famille_lier_par_code('${parent}', 'ABC234', 5, 300)`), /CODE_INVALIDE/);
    await db.exec(`update profiles set family_code = 'ABCDEFGHJKLM' where id = '${student}'`);
    assert.equal(await scalar(`select statut from public.famille_lier_par_code('${parent}', 'ABCDEFGHJKLM', 5, 300)`), "ok");
    assert.equal(await scalar(`select public.famille_capacite_restante('${parent}')`), 0);

    const jeko = (id: string, devise: string) =>
      `select public.process_jeko_payment_webhook(${id}, '${payment}', 100000, ${devise}, 'mobile', 'store')`;
    assert.equal(await scalar(jeko("'lien:123'", "null")), "ignored");
    assert.equal(await scalar(jeko("null", "'XOF'")), "ignored");
    assert.equal(await scalar(jeko("'lien:autre'", "'XOF'")), "ignored");
    await db.exec(`update payments set provider_ref = null where id = '${payment}'`);
    assert.equal(await scalar(jeko("'lien:123'", "'XOF'")), "retry");
    assert.equal(await scalar(`select status from payments where id = '${payment}'`), "pending");
    await db.exec(`update payments set provider_ref = 'lien:123' where id = '${payment}'`);
    await db.exec(`insert into payments values
      ('00000000-0000-4000-8000-000000000005', 'jeko', 'lien:123', 1000, 'mobile', 'pending', null)`);
    assert.equal(await scalar(`select public.process_jeko_payment_webhook('lien:123', null, 100000, 'XOF', 'mobile', 'store')`), "ignored");
    await db.exec("delete from payments where id = '00000000-0000-4000-8000-000000000005'");
    assert.equal(await scalar(jeko("'lien:123'", "'XOF'")), "processed");
    assert.equal(await scalar(jeko("'lien:123'", "'XOF'")), "already_processed");
    await db.exec(`insert into payments values
      ('00000000-0000-4000-8000-000000000006', 'manuel-wave', 'manuel:wave:test', 1000, null, 'pending', null)`);
    await assert.rejects(db.exec(`select activate_subscription('00000000-0000-4000-8000-000000000006')`),
      /PAIEMENT_MANUEL_NON_VERIFIE/);

    const action = `select public.admin_referral_action('${admin}', 'referral.referrer.updated', '${parent}',
      '{"custom_pct":12,"active":true,"payout_operator":"wave","payout_phone":"0700000000","payout_name":"Titulaire"}'::jsonb)`;
    await assert.rejects(db.exec(action.replace(admin, parent)), /ACCES_REFUSE/);
    assert.equal(await scalar(action), "ok");
    assert.equal(await scalar("select details ? 'payout_phone' from admin_audit_logs"), false);
    assert.equal(await scalar("select details ? 'payout_name' from admin_audit_logs"), false);
    assert.equal(await scalar(`select admin_referral_action('${admin}', 'referral.rates.updated', 'special',
      '{"commission_pct":12,"commission_fixed_xof":0,"invitee_discount_pct":0,"eligible":true,
        "promo_pct":5,"promo_debut":"2026-12-01","promo_fin":"2026-12-31"}')`), "ok");
    assert.equal(await scalar("select eligible from referral_settings where tier = 'special'"), true);
    await db.exec(`insert into subscriptions values
      ('${student}', 'standard', 'active', now() - interval '1 day', now() + interval '1 day', null),
      ('${student}', 'standard', 'active', now() + interval '1 day', now() + interval '2 days', null)`);
    const revoke = `select public.admin_revoke_subscription('${admin}', '${student}')`;
    await assert.rejects(db.exec(revoke.replace(admin, parent)), /ACCES_REFUSE/);
    assert.equal(await scalar(revoke), "ok");
    assert.equal(await scalar("select count(*)::integer from subscriptions"), 1);
    await db.exec(`create function fail_audit() returns trigger language plpgsql as $$
      begin raise exception 'AUDIT_UNAVAILABLE'; end; $$;
      create trigger fail_audit before insert on admin_audit_logs for each row execute function fail_audit();`);
    await assert.rejects(db.exec(action.replace('"custom_pct":12', '"custom_pct":25')), /AUDIT_UNAVAILABLE/);
    assert.equal(await scalar("select custom_pct from referrers"), "12");
    await db.exec(`insert into subscriptions values
      ('${student}', 'premium', 'active', now() + interval '1 day', now() + interval '2 days', null)`);
    await assert.rejects(db.exec(revoke), /AUDIT_UNAVAILABLE/);
    assert.equal(await scalar("select count(*)::integer from subscriptions where starts_at > now()"), 1);
    await db.exec("set role authenticated");
    await assert.rejects(db.exec(action), /permission denied/);
  } finally {
    await db.close();
  }
});
