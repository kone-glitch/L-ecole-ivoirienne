-- Parrainage : chaque compte peut inviter, commissions sur tous les paiements confirmés.
-- Aucune donnée existante n'est modifiée. Tout est lu et écrit côté serveur (service_role).

-- 1. Réglages
create table if not exists public.referral_config (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  hold_days integer not null default 7 check (hold_days between 0 and 60),
  min_payout_xof integer not null default 2000 check (min_payout_xof between 0 and 1000000),
  -- Frais retenus sur chaque retrait en argent, fixés par l'admin
  withdrawal_fee_pct numeric(5, 2) not null default 0 check (withdrawal_fee_pct between 0 and 50),
  updated_at timestamptz not null default now()
);
insert into public.referral_config (singleton) values (true) on conflict do nothing;

create table if not exists public.referral_settings (
  tier text primary key check (tier in ('standard', 'premium')),
  commission_pct numeric(5, 2) not null default 0 check (commission_pct between 0 and 90),
  commission_fixed_xof integer not null default 0 check (commission_fixed_xof between 0 and 1000000),
  invitee_discount_pct numeric(5, 2) not null default 0 check (invitee_discount_pct between 0 and 50),
  updated_at timestamptz not null default now()
);
insert into public.referral_settings (tier) values ('standard'), ('premium') on conflict do nothing;

-- 2. Parrains et filleuls
create table if not exists public.referrers (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z0-9]{4,12}$'),
  custom_pct numeric(5, 2) check (custom_pct between 0 and 90),
  payout_mode text not null default 'credit' check (payout_mode in ('money', 'credit')),
  payout_phone text check (payout_phone is null or payout_phone ~ '^0[0-9]{9}$'),
  -- Compte de retrait
  payout_operator text check (payout_operator is null or payout_operator in ('wave', 'orange', 'mtn', 'moov')),
  payout_name text check (payout_name is null or length(payout_name) between 2 and 80),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists referred_by uuid references public.profiles (id) on delete set null;
create index if not exists profiles_referred_by_idx on public.profiles (referred_by) where referred_by is not null;

-- 3. Commissions (une par paiement) et versements
create table if not exists public.referral_commissions (
  id bigint generated always as identity primary key,
  payment_id uuid not null unique references public.payments (id) on delete cascade,
  referrer_id uuid not null references public.profiles (id) on delete cascade,
  referred_id uuid references public.profiles (id) on delete set null,
  base_xof integer not null check (base_xof >= 0),
  amount_xof integer not null check (amount_xof >= 0),
  status text not null default 'valid' check (status in ('valid', 'cancelled')),
  available_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists referral_commissions_referrer_idx on public.referral_commissions (referrer_id);

create table if not exists public.referral_payouts (
  id bigint generated always as identity primary key,
  referrer_id uuid not null references public.profiles (id) on delete cascade,
  mode text not null check (mode in ('money', 'credit')),
  amount_xof integer not null check (amount_xof > 0),
  payment_id uuid references public.payments (id) on delete set null,
  note text check (note is null or length(note) <= 200),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists referral_payouts_referrer_idx on public.referral_payouts (referrer_id);

-- Demandes de retrait : le parrain demande, l'admin envoie l'argent puis valide (ou refuse)
create table if not exists public.referral_withdrawals (
  id bigint generated always as identity primary key,
  referrer_id uuid not null references public.profiles (id) on delete cascade,
  amount_xof integer not null check (amount_xof > 0),
  fee_pct numeric(5, 2) not null,
  fee_xof integer not null check (fee_xof >= 0),
  net_xof integer not null check (net_xof >= 0),
  operator text not null,
  phone text not null,
  holder_name text not null,
  status text not null default 'requested' check (status in ('requested', 'paid', 'rejected')),
  note text check (note is null or length(note) <= 200),
  processed_by uuid references public.profiles (id) on delete set null,
  processed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists referral_withdrawals_referrer_idx on public.referral_withdrawals (referrer_id);
create unique index if not exists referral_withdrawals_one_open_idx
  on public.referral_withdrawals (referrer_id) where status = 'requested';

-- Accès : uniquement via le serveur
alter table public.referral_config enable row level security;
alter table public.referral_settings enable row level security;
alter table public.referrers enable row level security;
alter table public.referral_commissions enable row level security;
alter table public.referral_payouts enable row level security;
alter table public.referral_withdrawals enable row level security;
revoke all on table public.referral_config, public.referral_settings, public.referrers,
  public.referral_commissions, public.referral_payouts, public.referral_withdrawals from anon, authenticated;
-- Le parrain d'un compte ne se modifie jamais depuis le navigateur
revoke update (referred_by) on table public.profiles from anon, authenticated;

-- 4. Commission calculée par la base quand un paiement réel devient « réussi »
create or replace function public.referral_on_payment_success()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_config public.referral_config;
  v_student public.profiles;
  v_payer public.profiles;
  v_referrer uuid;
  v_referred uuid;
  v_ref public.referrers;
  v_settings public.referral_settings;
  v_tier text;
  v_amount integer;
begin
  if new.status <> 'success' or (tg_op = 'UPDATE' and old.status = 'success') then
    return new;
  end if;
  -- Seuls les encaissements réels comptent (ni test, ni crédit de parrainage)
  if not (new.provider in ('saspay', 'jeko') or new.provider like 'manuel-%') then
    return new;
  end if;
  if coalesce(new.amount_xof, 0) <= 0 then
    return new;
  end if;

  select * into v_config from public.referral_config where singleton;
  if not found or not v_config.enabled then
    return new;
  end if;

  select * into v_payer from public.profiles where id = new.parent_id;
  if new.student_id is not null then
    select * into v_student from public.profiles where id = new.student_id;
  end if;

  v_referrer := coalesce(v_student.referred_by, v_payer.referred_by);
  v_referred := case when v_student.referred_by is not null then v_student.id else v_payer.id end;
  if v_referrer is null then
    return new;
  end if;

  -- Anti-fraude : pas de commission au sein d'une même famille
  if v_referrer in (new.parent_id, coalesce(new.student_id, new.parent_id))
    or v_referrer = v_student.parent_id
    or exists (
      select 1 from public.profiles as r
      where r.id = v_referrer
        and (r.parent_id is not null and r.parent_id in (new.parent_id, coalesce(v_student.parent_id, new.parent_id)))
    )
  then
    return new;
  end if;

  select * into v_ref from public.referrers where user_id = v_referrer;
  if not found or not v_ref.active then
    return new;
  end if;

  select tier into v_tier from public.plans where id = new.plan_id;
  select * into v_settings from public.referral_settings where tier = v_tier;
  if not found then
    return new;
  end if;

  if v_ref.custom_pct is not null then
    v_amount := floor(new.amount_xof * v_ref.custom_pct / 100);
  elsif v_settings.commission_fixed_xof > 0 then
    v_amount := least(v_settings.commission_fixed_xof, new.amount_xof);
  else
    v_amount := floor(new.amount_xof * v_settings.commission_pct / 100);
  end if;
  if v_amount <= 0 then
    return new;
  end if;

  insert into public.referral_commissions (payment_id, referrer_id, referred_id, base_xof, amount_xof, available_at)
  values (new.id, v_referrer, v_referred, new.amount_xof, v_amount, now() + make_interval(days => v_config.hold_days))
  on conflict (payment_id) do nothing;
  return new;
end;
$function$;

revoke all on function public.referral_on_payment_success() from public, anon, authenticated;

drop trigger if exists payments_referral_commission on public.payments;
create trigger payments_referral_commission
  after insert or update of status on public.payments
  for each row execute function public.referral_on_payment_success();

-- 5. Solde d'un parrain (les retraits demandés sont réservés)
create or replace function public.referral_balance(p_user uuid)
returns table (waiting_xof bigint, available_xof bigint, paid_xof bigint, reserved_xof bigint, balance_xof bigint)
language sql
stable
security definer
set search_path = pg_catalog, public
as $function$
  with c as (
    select
      coalesce(sum(amount_xof) filter (where status = 'valid' and available_at > now()), 0) as attente,
      coalesce(sum(amount_xof) filter (where status = 'valid' and available_at <= now()), 0) as dispo
    from public.referral_commissions where referrer_id = p_user
  ), p as (
    select coalesce(sum(amount_xof), 0) as verse from public.referral_payouts where referrer_id = p_user
  ), r as (
    select coalesce(sum(amount_xof), 0) as reserve
    from public.referral_withdrawals where referrer_id = p_user and status = 'requested'
  )
  select c.attente, c.dispo, p.verse, r.reserve, c.dispo - p.verse - r.reserve from c, p, r;
$function$;
revoke all on function public.referral_balance(uuid) from public, anon, authenticated;
grant execute on function public.referral_balance(uuid) to service_role;

-- 6. Retraits en argent
create or replace function public.referral_request_withdrawal(p_referrer uuid, p_amount integer)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_ref public.referrers;
  v_config public.referral_config;
  v_solde bigint;
  v_frais integer;
begin
  select * into v_ref from public.referrers where user_id = p_referrer for update;
  if not found or not v_ref.active then return 'REFERRER_NOT_FOUND'; end if;
  if v_ref.payout_operator is null or v_ref.payout_phone is null or v_ref.payout_name is null then
    return 'NO_ACCOUNT';
  end if;
  select * into v_config from public.referral_config where singleton;
  if p_amount is null or p_amount < greatest(v_config.min_payout_xof, 1) then return 'BELOW_MINIMUM'; end if;
  if exists (select 1 from public.referral_withdrawals where referrer_id = p_referrer and status = 'requested') then
    return 'ALREADY_OPEN';
  end if;
  select balance_xof into v_solde from public.referral_balance(p_referrer);
  if p_amount > v_solde then return 'INSUFFICIENT_BALANCE'; end if;

  v_frais := ceil(p_amount * v_config.withdrawal_fee_pct / 100);
  insert into public.referral_withdrawals
    (referrer_id, amount_xof, fee_pct, fee_xof, net_xof, operator, phone, holder_name)
  values
    (p_referrer, p_amount, v_config.withdrawal_fee_pct, v_frais, p_amount - v_frais,
     v_ref.payout_operator, v_ref.payout_phone, v_ref.payout_name);
  return 'ok';
end;
$function$;
revoke all on function public.referral_request_withdrawal(uuid, integer) from public, anon, authenticated;
grant execute on function public.referral_request_withdrawal(uuid, integer) to service_role;

-- L'admin valide après avoir envoyé l'argent lui-même, ou refuse (le montant redevient disponible)
create or replace function public.referral_process_withdrawal(p_id bigint, p_admin uuid, p_paid boolean, p_note text)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_retrait public.referral_withdrawals;
begin
  select * into v_retrait from public.referral_withdrawals where id = p_id for update;
  if not found then return 'NOT_FOUND'; end if;
  if v_retrait.status <> 'requested' then return 'ALREADY_PROCESSED'; end if;

  update public.referral_withdrawals
  set status = case when p_paid then 'paid' else 'rejected' end,
      note = nullif(left(p_note, 200), ''),
      processed_by = p_admin,
      processed_at = now()
  where id = p_id;

  if p_paid then
    insert into public.referral_payouts (referrer_id, mode, amount_xof, note, created_by)
    values (v_retrait.referrer_id, 'money', v_retrait.amount_xof,
            'Retrait n°' || p_id || ' · net envoyé ' || v_retrait.net_xof || ' FCFA', p_admin);
  end if;
  return 'ok';
end;
$function$;
revoke all on function public.referral_process_withdrawal(bigint, uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.referral_process_withdrawal(bigint, uuid, boolean, text) to service_role;

-- 7. Conversion du solde en abonnement (même activation qu'un paiement)
create or replace function public.referral_redeem_credit(p_referrer uuid, p_plan integer, p_student uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_solde bigint;
  v_plan public.plans;
  v_payment uuid;
  v_resultat text;
begin
  perform 1 from public.referrers where user_id = p_referrer and active for update;
  if not found then return 'REFERRER_NOT_FOUND'; end if;

  select * into v_plan from public.plans where id = p_plan and active and tier in ('standard', 'premium');
  if not found then return 'PLAN_NOT_FOUND'; end if;

  select balance_xof into v_solde from public.referral_balance(p_referrer);
  if v_plan.price_xof > v_solde then return 'INSUFFICIENT_BALANCE'; end if;

  insert into public.payments (parent_id, student_id, plan_id, provider, provider_ref, amount_xof, status, payment_method)
  values (p_referrer, p_student, v_plan.id, 'parrainage', 'parrainage:' || gen_random_uuid(), v_plan.price_xof, 'pending', 'parrainage')
  returning id into v_payment;

  select public.activate_subscription_for_student(v_payment, p_student) into v_resultat;
  if not exists (select 1 from public.payments where id = v_payment and status = 'success') then
    raise exception 'REFERRAL_CREDIT_ACTIVATION_FAILED';
  end if;

  insert into public.referral_payouts (referrer_id, mode, amount_xof, payment_id, created_by)
  values (p_referrer, 'credit', v_plan.price_xof, v_payment, p_referrer);
  return 'ok';
end;
$function$;
revoke all on function public.referral_redeem_credit(uuid, integer, uuid) from public, anon, authenticated;
grant execute on function public.referral_redeem_credit(uuid, integer, uuid) to service_role;
