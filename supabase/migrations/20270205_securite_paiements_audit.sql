-- À appliquer avant le code serveur correspondant. Aucun paiement ni tarif n'est modifié.
begin;
set local lock_timeout = '5s';

-- Une notification signée doit désigner le paiement enregistré et préciser sa devise.
create or replace function public.process_jeko_payment_webhook(
  p_request_id text, p_reference uuid, p_amount_cents bigint,
  p_currency text, p_method text, p_store_id text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  v_payment public.payments%rowtype;
  v_status text;
begin
  if nullif(btrim(p_store_id), '') is null
    or p_amount_cents is null or p_amount_cents <= 0
    or p_currency is distinct from 'XOF'
    or nullif(btrim(p_request_id), '') is null
  then
    return 'ignored';
  end if;

  begin
    select payment.* into strict v_payment
    from public.payments as payment
    where payment.provider = 'jeko' and payment.provider_ref = p_request_id
    for update;
  exception when no_data_found or too_many_rows then
    -- Une notification peut arriver avant l'enregistrement de la référence fournisseur.
    -- On demande un nouvel essai sans jamais activer sur la seule référence interne.
    if p_reference is not null and exists (
      select 1 from public.payments p
      where p.id = p_reference and p.provider = 'jeko' and p.provider_ref is null
        and p.status = 'pending' and p.amount_xof::bigint * 100 = p_amount_cents
        and (p.payment_method is null or p.payment_method = p_method)
    ) then return 'retry'; end if;
    return 'ignored';
  end;
  if p_reference is not null and p_reference <> v_payment.id then return 'ignored'; end if;
  if (v_payment.amount_xof::bigint * 100) is distinct from p_amount_cents then return 'ignored'; end if;
  if v_payment.payment_method is not null
    and v_payment.payment_method is distinct from p_method then return 'ignored'; end if;
  if v_payment.status = 'success' then return 'already_processed'; end if;
  if v_payment.status = 'failed' then
    update public.payments set status = 'pending' where id = v_payment.id;
  elsif v_payment.status is distinct from 'pending' then
    return 'ignored';
  end if;

  if v_payment.student_id is not null then
    perform public.activate_subscription_for_student(v_payment.id, v_payment.student_id);
  else
    perform public.activate_subscription(v_payment.id);
  end if;
  select payment.status into v_status from public.payments payment where payment.id = v_payment.id;
  if v_status = 'success' then return 'processed'; end if;
  raise exception 'PAYMENT_ACTIVATION_FAILED';
end;
$function$;

revoke all on function public.process_jeko_payment_webhook(text, uuid, bigint, text, text, text)
  from public, anon, authenticated;
grant execute on function public.process_jeko_payment_webhook(text, uuid, bigint, text, text, text)
  to service_role;

-- Une référence saisie librement ne confirme pas un encaissement. Bloque aussi
-- les anciennes versions du serveur qui tenteraient encore une activation manuelle.
create or replace function public.refuser_paiement_manuel_non_verifie()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $function$
begin
  if new.status::text = 'success' and new.provider::text like 'manuel-%'
    and (tg_op = 'INSERT' or old.status is distinct from new.status
      or old.provider is distinct from new.provider)
  then
    raise exception 'PAIEMENT_MANUEL_NON_VERIFIE';
  end if;
  return new;
end;
$function$;

drop trigger if exists payments_refuse_unverified_manual on public.payments;
create trigger payments_refuse_unverified_manual
before insert or update of status, provider on public.payments
for each row execute function public.refuser_paiement_manuel_non_verifie();
revoke all on function public.refuser_paiement_manuel_non_verifie() from public, anon, authenticated;

-- Les opérations de parrainage et leur trace sont validées dans la même transaction.
-- Les coordonnées de retrait restent dans les tables dédiées et sont exclues du journal.
create or replace function public.admin_referral_action(
  p_actor uuid, p_action text, p_target text, p_values jsonb
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
set lock_timeout = '5s'
as $function$
declare
  v_type text;
  v_details jsonb := '{}'::jsonb;
  v_result text;
begin
  if not exists (
    select 1 from public.platform_admin_control c
    join public.profiles p on p.id = c.primary_admin_id
    where c.singleton and c.primary_admin_id = p_actor and p.role::text = 'admin'
  ) then raise exception 'ACCES_REFUSE'; end if;

  case p_action
    when 'referral.config.updated' then
      update public.referral_config set
        enabled = (p_values->>'enabled')::boolean,
        hold_days = (p_values->>'hold_days')::integer,
        min_payout_xof = (p_values->>'min_payout_xof')::integer,
        withdrawal_fee_pct = (p_values->>'withdrawal_fee_pct')::numeric,
        max_payout_xof = case when p_values ? 'max_payout_xof' then (p_values->>'max_payout_xof')::integer else max_payout_xof end,
        max_commission_xof = case when p_values ? 'max_commission_xof' then (p_values->>'max_commission_xof')::integer else max_commission_xof end,
        premier_paiement_seulement = coalesce((p_values->>'premier_paiement_seulement')::boolean, premier_paiement_seulement),
        retraits_ouverts = coalesce((p_values->>'retraits_ouverts')::boolean, retraits_ouverts),
        updated_at = now()
      where singleton;
      if not found then return 'NOT_FOUND'; end if;
      v_type := 'referral_config';
      v_details := jsonb_build_object('enabled', p_values->'enabled', 'hold_days', p_values->'hold_days',
        'min_payout_xof', p_values->'min_payout_xof', 'withdrawal_fee_pct', p_values->'withdrawal_fee_pct');
      v_details := v_details || (select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
        from jsonb_each(p_values) where key in ('max_payout_xof', 'max_commission_xof',
          'premier_paiement_seulement', 'retraits_ouverts'));
    when 'referral.rates.updated' then
      if p_target is null or p_target not in ('standard', 'premium', 'special') then return 'NOT_FOUND'; end if;
      update public.referral_settings set
        commission_pct = (p_values->>'commission_pct')::numeric,
        commission_fixed_xof = (p_values->>'commission_fixed_xof')::integer,
        invitee_discount_pct = (p_values->>'invitee_discount_pct')::numeric,
        eligible = coalesce((p_values->>'eligible')::boolean, eligible),
        promo_pct = case when p_values ? 'promo_pct' then (p_values->>'promo_pct')::numeric else promo_pct end,
        promo_debut = case when p_values ? 'promo_debut' then (p_values->>'promo_debut')::date else promo_debut end,
        promo_fin = case when p_values ? 'promo_fin' then (p_values->>'promo_fin')::date else promo_fin end,
        updated_at = now()
      where tier = p_target;
      if not found then return 'NOT_FOUND'; end if;
      v_type := 'referral_settings';
      v_details := jsonb_build_object('commission_pct', p_values->'commission_pct',
        'commission_fixed_xof', p_values->'commission_fixed_xof',
        'invitee_discount_pct', p_values->'invitee_discount_pct');
      v_details := v_details || (select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
        from jsonb_each(p_values) where key in ('eligible', 'promo_pct', 'promo_debut', 'promo_fin'));
    when 'referral.referrer.updated' then
      update public.referrers set
        custom_pct = (p_values->>'custom_pct')::numeric,
        active = (p_values->>'active')::boolean,
        payout_operator = p_values->>'payout_operator',
        payout_phone = p_values->>'payout_phone',
        payout_name = p_values->>'payout_name'
      where user_id = p_target::uuid;
      if not found then return 'NOT_FOUND'; end if;
      v_type := 'referrers';
      v_details := jsonb_build_object('custom_pct', p_values->'custom_pct', 'active', p_values->'active',
        'payout_updated', true);
    when 'referral.withdrawal.paid', 'referral.withdrawal.rejected' then
      v_result := public.referral_process_withdrawal(p_target::bigint, p_actor,
        p_action = 'referral.withdrawal.paid', left(p_values->>'note', 200));
      if v_result is distinct from 'ok' then return coalesce(v_result, 'ERROR'); end if;
      v_type := 'referral_withdrawals';
    when 'referral.commission.cancelled' then
      update public.referral_commissions set status = 'cancelled'
      where id = p_target::bigint and status = 'valid';
      if not found then return 'NOT_FOUND'; end if;
      v_type := 'referral_commissions';
    else
      raise exception 'ACTION_INVALIDE';
  end case;

  insert into public.admin_audit_logs (actor_id, action, resource_type, resource_id, result, details)
  values (p_actor, p_action, v_type, p_target, 'success', v_details);
  return 'ok';
end;
$function$;

revoke all on function public.admin_referral_action(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.admin_referral_action(uuid, text, text, jsonb) to service_role;

-- Retirer un abonnement et consigner l'opération dans la même transaction.
create or replace function public.admin_revoke_subscription(p_actor uuid, p_user uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
set lock_timeout = '5s'
as $function$
declare
  v_role text;
  v_now timestamptz := now();
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = p_actor and p.role::text = 'admin' and (
      exists (select 1 from public.platform_admin_control c where c.singleton and c.primary_admin_id = p_actor)
      or exists (select 1 from public.admin_members m
        where m.user_id = p_actor and m.active and 'users:manage' = any(m.permissions))
    )
  ) then raise exception 'ACCES_REFUSE'; end if;

  select role::text into v_role from public.profiles where id = p_user;
  if v_role is null or v_role not in ('parent', 'student') then return 'NOT_FOUND'; end if;

  delete from public.subscriptions
  where starts_at > v_now and (
    (v_role = 'student' and (parent_id = p_user or student_id = p_user))
    or (v_role = 'parent' and parent_id = p_user and student_id is null)
  );
  update public.subscriptions set ends_at = v_now
  where starts_at <= v_now and ends_at > v_now and (
    (v_role = 'student' and (parent_id = p_user or student_id = p_user))
    or (v_role = 'parent' and parent_id = p_user and student_id is null)
  );
  insert into public.admin_audit_logs (actor_id, action, resource_type, resource_id, result, details)
  values (p_actor, 'subscription.revoked', 'subscriptions', p_user::text, 'success', '{}'::jsonb);
  return 'ok';
end;
$function$;

revoke all on function public.admin_revoke_subscription(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_revoke_subscription(uuid, uuid) to service_role;

notify pgrst, 'reload schema';
commit;
