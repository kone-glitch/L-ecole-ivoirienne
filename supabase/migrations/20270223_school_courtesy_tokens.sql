begin;

-- Les échanges locaux n’ont aucun coût fournisseur. Ne pas les mettre dans ai_usage :
-- le journal des modèles doit continuer de distinguer les mesures réelles.
create table public.ai_school_courtesy_usage (
  student_id uuid not null references public.profiles(id) on delete cascade,
  jour date not null,
  tokens bigint not null check (tokens between 1 and 100000000),
  primary key (student_id, jour)
);
alter table public.ai_school_courtesy_usage enable row level security;
revoke all on table public.ai_school_courtesy_usage from public, anon, authenticated;

create or replace function public.ai_school_wallet(p_user uuid)
returns table (plafond bigint, solde bigint, consommes bigint)
language sql stable security definer set search_path = ''
as $$
  with limite as (
    select l.school_tokens_per_day::bigint as plafond
    from public.profiles p
    join public.tier_limits l on l.tier = public.current_tier(p_user)
    where p.id = p_user and p.role::text = 'student' and p.level_id is not null
  ), journal as (
    select
      coalesce(sum(case
        when u.status <> 'reserved' and u.input_tokens is not null and u.output_tokens is not null
          then u.input_tokens::bigint + u.output_tokens::bigint
        else u.school_wallet_reservation end), 0)::bigint as retenus,
      coalesce(sum(case
        when u.status <> 'reserved' and u.input_tokens is not null and u.output_tokens is not null
          then u.input_tokens::bigint + u.output_tokens::bigint
        else 0 end), 0)::bigint as consommes
    from public.ai_usage u
    where u.user_id = p_user and u.school_wallet_reservation is not null
      and u.error_code is null and u.status <> 'released'
      and u.created_at >= (date_trunc('day', now() at time zone 'Africa/Abidjan') at time zone 'Africa/Abidjan')
      and u.created_at < ((date_trunc('day', now() at time zone 'Africa/Abidjan') + interval '1 day') at time zone 'Africa/Abidjan')
  ), courtoisie as (
    select coalesce(sum(c.tokens), 0)::bigint as tokens
    from public.ai_school_courtesy_usage c
    where c.student_id = p_user and c.jour = (now() at time zone 'Africa/Abidjan')::date
  )
  select limite.plafond, case when limite.plafond is not null
    then greatest(limite.plafond - journal.retenus - courtoisie.tokens, 0) end, journal.consommes + courtoisie.tokens
  from limite cross join journal cross join courtoisie;
$$;

-- Même verrou que les réservations modèle : empêcher deux débits qui dépassent le solde.
create function public.consume_school_courtesy_tokens(p_student uuid, p_tokens integer)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'Africa/Abidjan')::date;
  v_plafond bigint;
  v_solde bigint;
begin
  if p_tokens is null or p_tokens not between 1 and 256 then return 'invalid'; end if;
  perform 1 from public.ai_budget_control where singleton for update;
  if not found then return 'unavailable'; end if;
  select w.plafond, w.solde into v_plafond, v_solde from public.ai_school_wallet(p_student) w;
  if not found then return 'unavailable'; end if;
  if v_plafond is null then return 'legacy'; end if;
  if p_tokens > v_solde then return 'limit'; end if;
  insert into public.ai_school_courtesy_usage (student_id, jour, tokens)
  values (p_student, v_day, p_tokens)
  on conflict (student_id, jour) do update set tokens = public.ai_school_courtesy_usage.tokens + excluded.tokens;
  return 'ok';
end;
$$;
revoke all on function public.consume_school_courtesy_tokens(uuid, integer) from public, anon, authenticated;
grant execute on function public.consume_school_courtesy_tokens(uuid, integer) to service_role;

notify pgrst, 'reload schema';
commit;
