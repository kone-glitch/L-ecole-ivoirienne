create index if not exists payments_saspay_reference_idx
  on public.payments (provider_ref)
  where provider = 'saspay' and provider_ref is not null;

-- Reuse an unfinished checkout instead of opening multiple payable sessions
-- for one payer at the same time. Sandbox and production remain separate.
create unique index if not exists payments_one_pending_saspay_parent_idx
  on public.payments (parent_id)
  where provider = 'saspay' and status = 'pending';

create unique index if not exists payments_one_pending_saspay_sandbox_parent_idx
  on public.payments (parent_id)
  where provider = 'saspay_sandbox' and status = 'pending';

create or replace function public.process_saspay_payment_webhook(
  p_provider_ref text,
  p_payment_id uuid,
  p_amount_xof bigint,
  p_status text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_payment public.payments%rowtype;
  v_status text;
  v_activation text;
  v_event_status text := upper(coalesce(p_status, ''));
begin
  if nullif(p_provider_ref, '') is null
    or p_payment_id is null
    or p_amount_xof is null
    or p_amount_xof <= 0
    or v_event_status not in ('SUCCESS', 'FAILED') then
    return 'ignored';
  end if;

  select payment.* into v_payment
  from public.payments as payment
  where payment.id = p_payment_id
    and payment.provider = 'saspay'
  for update;

  if not found or v_payment.amount_xof::bigint <> p_amount_xof then
    return 'ignored';
  end if;
  if v_payment.provider_ref is not null
    and v_payment.provider_ref <> p_provider_ref then
    return 'ignored';
  end if;
  if v_payment.status = 'success' then
    return case when v_event_status = 'SUCCESS' then 'already_processed' else 'ignored' end;
  end if;
  if v_payment.status = 'failed' then
    if v_event_status = 'FAILED' then
      return 'already_processed';
    end if;
    -- A late confirmed success can follow a local timeout or stale failure.
    update public.payments
    set status = 'pending', provider_ref = p_provider_ref
    where id = p_payment_id;
    v_payment.status := 'pending';
    v_payment.provider_ref := p_provider_ref;
  end if;
  if v_payment.status <> 'pending' then
    return 'ignored';
  end if;

  update public.payments
  set provider_ref = p_provider_ref
  where id = p_payment_id and provider_ref is null;

  if v_event_status = 'FAILED' then
    update public.payments set status = 'failed' where id = p_payment_id;
    return 'processed';
  end if;

  if v_payment.student_id is not null then
    select public.activate_subscription_for_student(p_payment_id, v_payment.student_id)
      into v_activation;
  else
    select public.activate_subscription(p_payment_id)::text into v_activation;
  end if;

  select payment.status into v_status
  from public.payments as payment
  where payment.id = p_payment_id;

  if v_status = 'success' then
    return 'processed';
  end if;
  raise exception 'SASPAY_PAYMENT_ACTIVATION_FAILED';
end;
$function$;

revoke all on function public.process_saspay_payment_webhook(text, uuid, bigint, text)
  from public, anon, authenticated;
grant execute on function public.process_saspay_payment_webhook(text, uuid, bigint, text)
  to service_role;

-- Retire reconciliation functions from providers no longer used for checkout.
drop index if exists public.payments_paydunya_reference_idx;
drop index if exists public.payments_feexpay_reference_idx;
drop function if exists public.process_paydunya_payment_webhook(text, uuid, bigint, text);
drop function if exists public.process_feexpay_payment_webhook(text, uuid, bigint, text);
