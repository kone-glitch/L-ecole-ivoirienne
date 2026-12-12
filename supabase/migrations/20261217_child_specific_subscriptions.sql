alter table public.payments
  add column if not exists student_id uuid references public.profiles(id) on delete set null;

alter table public.subscriptions
  add column if not exists student_id uuid references public.profiles(id) on delete set null;

create index if not exists payments_student_id_idx
  on public.payments (student_id)
  where student_id is not null;

create index if not exists subscriptions_student_id_idx
  on public.subscriptions (student_id)
  where student_id is not null;

create or replace function public.attach_subscription_student_target()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_student_id text;
begin
  v_student_id := nullif(current_setting('app.subscription_student_id', true), '');
  if v_student_id is not null then
    new.student_id := v_student_id::uuid;
    -- subscriptions.parent_id is the account whose entitlements are checked by
    -- current_tier/consume_ai_question. Keep the entitlement on this one student.
    new.parent_id := v_student_id::uuid;
  end if;
  return new;
end;
$function$;

drop trigger if exists subscriptions_attach_student_target on public.subscriptions;
create trigger subscriptions_attach_student_target
before insert or update on public.subscriptions
for each row execute function public.attach_subscription_student_target();

revoke all on function public.attach_subscription_student_target() from public, anon, authenticated, service_role;

create or replace function public.activate_subscription_for_student(
  p_payment uuid,
  p_student uuid
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_result text;
begin
  if not exists (
    select 1
    from public.payments as payment
    join public.profiles as student on student.id = payment.student_id
    join public.profiles as payer on payer.id = payment.parent_id
    where payment.id = p_payment
      and payment.student_id = p_student
      and student.role::text = 'student'
      and (
        payment.parent_id = p_student
        or (payer.role::text = 'parent' and student.parent_id = payer.id)
      )
  ) then
    raise exception 'PAYMENT_BENEFICIARY_MISMATCH';
  end if;

  perform set_config('app.subscription_student_id', p_student::text, true);
  select public.activate_subscription(p_payment)::text into v_result;
  return v_result;
end;
$function$;

revoke all on function public.activate_subscription_for_student(uuid, uuid) from public, anon, authenticated;
grant execute on function public.activate_subscription_for_student(uuid, uuid) to service_role;
