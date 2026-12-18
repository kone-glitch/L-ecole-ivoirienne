-- Les quatre opérateurs existants restent sélectionnés par défaut.
alter table public.referral_config
  add column withdrawal_operators text[] not null default array['wave','orange','mtn','moov'],
  add constraint referral_withdrawal_operators_supported check (
    withdrawal_operators <@ array['wave','orange','mtn','moov']::text[]
    and cardinality(withdrawal_operators) <= 4
  );

create function public.admin_referral_withdrawal_operators(p_actor uuid, p_operators text[])
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
set lock_timeout = '5s'
as $function$
begin
  if not exists (
    select 1 from public.platform_admin_control c
    join public.profiles p on p.id = c.primary_admin_id
    where c.singleton and c.primary_admin_id = p_actor and p.role::text = 'admin'
  ) then raise exception 'ACCES_REFUSE'; end if;

  if p_operators is null or not (p_operators <@ array['wave','orange','mtn','moov']::text[])
    or cardinality(p_operators) <> (select count(distinct o) from unnest(p_operators) as t(o)) then
    return 'INVALID_OPERATORS';
  end if;

  update public.referral_config set withdrawal_operators = p_operators, updated_at = now() where singleton;
  if not found then return 'NOT_FOUND'; end if;

  insert into public.admin_audit_logs (actor_id, action, resource_type, result, details)
  values (p_actor, 'referral.withdrawal_operators.updated', 'referral_config', 'success',
    jsonb_build_object('withdrawal_operators', p_operators));
  return 'ok';
end;
$function$;

revoke all on function public.admin_referral_withdrawal_operators(uuid, text[]) from public, anon, authenticated;
grant execute on function public.admin_referral_withdrawal_operators(uuid, text[]) to service_role;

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
  select * into v_config from public.referral_config where singleton for share;
  if not found or not v_config.retraits_ouverts then return 'CLOSED'; end if;
  if not exists (select 1 from public.profiles
    where id = p_referrer and (role::text = 'parent' or parent_id is not null)) then return 'GUARDIAN_REQUIRED'; end if;
  if v_ref.payout_operator is null or v_ref.payout_phone is null or v_ref.payout_name is null then
    return 'NO_ACCOUNT';
  end if;
  if not (v_ref.payout_operator = any(v_config.withdrawal_operators)) then return 'OPERATOR_DISABLED'; end if;
  if p_amount is null or p_amount < greatest(v_config.min_payout_xof, 1) then return 'BELOW_MINIMUM'; end if;
  if p_amount > v_config.max_payout_xof then return 'ABOVE_MAXIMUM'; end if;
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

