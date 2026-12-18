-- Date de naissance déclarée à l'inscription et sélection sûre des modèles.
-- Un modèle non vérifié pour les mineurs reste réservé aux élèves de Terminale
-- dont la majorité a été confirmée par un administrateur.
begin;

alter table public.profiles
  add column if not exists birth_date date;
alter table public.profiles
  add column if not exists adult_verified_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_birth_date_range'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_birth_date_range
      check (birth_date is null or birth_date >= date '1900-01-01');
  end if;
end;
$$;

create or replace function public.guard_profile_birth_date()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.birth_date is not null and new.birth_date > current_date then
    raise exception 'birth_date_future';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_birth_date on public.profiles;
create trigger profiles_guard_birth_date
before insert or update of birth_date on public.profiles
for each row execute function public.guard_profile_birth_date();

create or replace function public.profile_is_adult(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join public.levels l on l.id = p.level_id
    where p.id = p_user
      and p.role::text = 'student'
      and lower(l.name) like 'terminale%'
      and p.adult_verified_at is not null
      and p.birth_date <= (current_date - interval '18 years')::date
  );
$$;

revoke all on function public.guard_profile_birth_date() from public, anon, authenticated, service_role;
revoke all on function public.profile_is_adult(uuid) from public, anon, authenticated;
grant execute on function public.profile_is_adult(uuid) to service_role;

-- Même réservation atomique qu'à la fondation, avec la seule exception contrôlée
-- pour un élève de Terminale majeur déclaré.
create or replace function public.ai_reserve_budget(
  p_agent text, p_model text, p_user uuid, p_input_tokens integer, p_output_tokens integer,
  p_purpose text default 'reponse'
)
returns table (status text, usage_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.ai_budget_control;
  a public.ai_agents;
  m public.ai_models;
  v_amount numeric(14,8);
  v_day timestamptz := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  v_id uuid;
  v_tier public.access_tier;
begin
  select * into c from public.ai_budget_control where singleton for update;
  if not found or not c.paid_enabled then return query select 'arret', null::uuid; return; end if;

  select * into a from public.ai_agents where id = p_agent;
  if not found or not a.enabled then return query select 'agent_inactif', null::uuid; return; end if;

  if a.for_students and p_user is null then
    return query select 'utilisateur_requis', null::uuid; return;
  end if;
  if a.for_students then
    v_tier := public.current_tier(p_user);
    select t.primary_model, t.fallback_model into a.primary_model, a.fallback_model
      from public.ai_tier_models t where t.tier = v_tier;
  end if;

  select * into m from public.ai_models where id = p_model;
  if not found or not m.enabled
    or p_model is distinct from a.primary_model and p_model is distinct from a.fallback_model then
    return query select 'modele_interdit', null::uuid; return;
  end if;
  if a.for_students and not m.minors_verified and not public.profile_is_adult(p_user) then
    return query select 'modele_mineurs', null::uuid; return;
  end if;
  if a.for_students and c.parental_consent_required and not public.ai_has_parental_consent(p_user) then
    return query select 'accord_parental', null::uuid; return;
  end if;
  if a.for_students then
    if v_tier < a.min_tier then
      return query select 'abonnement', null::uuid; return;
    end if;
    if p_purpose = 'reponse' and (select count(*) from public.ai_usage u join public.ai_agents g on g.id = u.agent_id
        where u.user_id = p_user and g.for_students and u.purpose = 'reponse'
          and u.status <> 'released' and u.error_code is null and u.created_at >= v_day)
      >= coalesce((select l.ai_questions_per_day from public.tier_limits l where l.tier = v_tier), 0) then
      return query select 'quota_abonnement', null::uuid; return;
    end if;
  end if;

  if p_input_tokens is null or p_output_tokens is null or p_input_tokens < 1 or p_output_tokens < 1
    or p_output_tokens > a.max_output_tokens
    or p_input_tokens::bigint + p_output_tokens > m.context_length then
    return query select 'taille_invalide', null::uuid; return;
  end if;
  if p_input_tokens > m.max_input_tokens then
    return query select 'modele_trop_long', null::uuid; return;
  end if;

  v_amount := ceil(
    (p_input_tokens * m.input_usd_per_m + p_output_tokens * m.output_usd_per_m)
    / 1000000 * c.safety_factor * 100000000
  ) / 100000000;
  if v_amount > c.max_request_usd then
    return query select 'plafond_requete', null::uuid; return;
  end if;
  if v_amount + (select coalesce(sum(coalesce(u.cost_usd, u.reserved_usd)), 0) from public.ai_usage u)
    > c.credit_usd - c.reserve_usd then
    return query select 'budget_global', null::uuid; return;
  end if;
  if v_amount + (select coalesce(sum(coalesce(u.cost_usd, u.reserved_usd)), 0) from public.ai_usage u
      where u.envelope = a.envelope)
    > (select b.cap_usd from public.ai_budgets b where b.envelope = a.envelope) then
    return query select 'budget_enveloppe', null::uuid; return;
  end if;
  if v_amount + (select coalesce(sum(coalesce(u.cost_usd, u.reserved_usd)), 0) from public.ai_usage u
      where u.agent_id = p_agent and u.created_at >= v_day) > a.daily_limit_usd then
    return query select 'budget_agent', null::uuid; return;
  end if;
  if p_user is not null and v_amount + (select coalesce(sum(coalesce(u.cost_usd, u.reserved_usd)), 0)
      from public.ai_usage u where u.user_id = p_user and u.created_at >= v_day) > c.user_daily_usd then
    return query select 'budget_utilisateur', null::uuid; return;
  end if;

  insert into public.ai_usage (agent_id, model_id, envelope, user_id, purpose, reserved_usd)
  values (p_agent, p_model, a.envelope, p_user, p_purpose, v_amount)
  returning id into v_id;
  return query select 'ok', v_id;
end;
$$;

revoke all on function public.ai_reserve_budget(text, text, uuid, integer, integer, text) from public, anon, authenticated;
grant execute on function public.ai_reserve_budget(text, text, uuid, integer, integer, text) to service_role;

commit;

