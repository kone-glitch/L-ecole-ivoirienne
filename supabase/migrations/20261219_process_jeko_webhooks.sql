create or replace function public.process_jeko_payment_webhook(
  p_request_id text,
  p_reference uuid,
  p_amount_cents bigint,
  p_currency text,
  p_method text,
  p_store_id text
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
begin
  if p_store_id is null or p_amount_cents is null or p_currency <> 'XOF' then
    return 'ignored';
  end if;
  if nullif(p_request_id, '') is null and p_reference is null then
    return 'ignored';
  end if;

  select payment.* into v_payment
  from public.payments as payment
  where payment.provider = 'jeko'
    and (
      (nullif(p_request_id, '') is not null and payment.provider_ref = p_request_id)
      or (p_reference is not null and payment.id = p_reference)
    )
  order by case when payment.provider_ref = p_request_id then 0 else 1 end
  limit 1
  for update;

  if not found then
    return 'ignored';
  end if;
  if p_reference is not null and p_reference <> v_payment.id then
    return 'ignored';
  end if;
  if nullif(p_request_id, '') is not null
    and v_payment.provider_ref is not null
    and v_payment.provider_ref <> p_request_id then
    return 'ignored';
  end if;
  if v_payment.amount_xof::bigint * 100 <> p_amount_cents then
    return 'ignored';
  end if;
  if v_payment.payment_method is not null
    and coalesce(v_payment.payment_method, '') <> coalesce(p_method, '') then
    return 'ignored';
  end if;

  if v_payment.status = 'success' then
    return 'already_processed';
  end if;
  if v_payment.status = 'failed' then
    update public.payments set status = 'pending' where id = v_payment.id;
  elsif v_payment.status <> 'pending' then
    return 'ignored';
  end if;

  if v_payment.student_id is not null then
    select public.activate_subscription_for_student(v_payment.id, v_payment.student_id)
      into v_activation;
  else
    select public.activate_subscription(v_payment.id)::text into v_activation;
  end if;

  select payment.status into v_status
  from public.payments as payment
  where payment.id = v_payment.id;

  if v_status = 'success' then
    return 'processed';
  end if;
  raise exception 'PAYMENT_ACTIVATION_FAILED';
end;
$function$;

revoke all on function public.process_jeko_payment_webhook(text, uuid, bigint, text, text, text)
  from public, anon, authenticated;
grant execute on function public.process_jeko_payment_webhook(text, uuid, bigint, text, text, text)
  to service_role;
