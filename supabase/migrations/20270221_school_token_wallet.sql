
begin;

-- Chaque offre reste sur l'ancien quota tant que l'administration n'a pas fixé son crédit.
alter table public.tier_limits
  add column if not exists school_tokens_per_day integer
    check (school_tokens_per_day between 1 and 100000000);

alter table public.ai_usage
  add column if not exists school_wallet_reservation bigint
    check (school_wallet_reservation > 0);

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
  )
  select limite.plafond, case when limite.plafond is not null
    then greatest(limite.plafond - journal.retenus, 0) end, journal.consommes
  from limite cross join journal;
$$;

-- Continue d'appliquer le plafond commun de demandes gratuites, sans limiter
-- individuellement le nombre de questions des élèves passés aux tokens.
create or replace function public.consume_school_wallet_exchange(p_student uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  t public.access_tier;
  v_day date := (now() at time zone 'Africa/Abidjan')::date;
  cap integer;
  global_used integer;
begin
  if not exists (select 1 from public.ai_school_wallet(p_student) where plafond is not null) then
    return 'legacy';
  end if;
  t := public.questions_compteur(p_student);
  insert into public.ai_global_usage (day, tier) values (v_day, t) on conflict do nothing;
  select ai_questions into global_used from public.ai_global_usage where day = v_day and tier = t for update;
  if t = 'gratuit' then
    select value into cap from public.app_settings where key = 'free_ai_global_daily_cap';
    if cap is not null and global_used >= cap then return 'global_limit'; end if;
  end if;
  update public.ai_global_usage set ai_questions = ai_questions + 1 where day = v_day and tier = t;
  return 'ok';
end;
$$;

revoke all on function public.ai_school_wallet(uuid), public.consume_school_wallet_exchange(uuid)
  from public, anon, authenticated;
grant execute on function public.ai_school_wallet(uuid), public.consume_school_wallet_exchange(uuid)
  to service_role;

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
  v_plafond bigint;
  v_solde bigint;
  v_jetons bigint;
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
    if p_purpose = 'reponse' and a.envelope = 'pedagogie' and p_agent in ('athena','newton','sofia','hermes') then
      select w.plafond, w.solde into v_plafond, v_solde from public.ai_school_wallet(p_user) w;
    end if;
    if v_plafond is null and p_purpose = 'reponse' and (select count(*) from public.ai_usage u join public.ai_agents g on g.id = u.agent_id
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

  if v_plafond is not null then
    v_jetons := p_input_tokens::bigint + p_output_tokens;
    if v_jetons > v_solde then
      return query select 'quota_portefeuille', null::uuid; return;
    end if;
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

  insert into public.ai_usage (agent_id, model_id, envelope, user_id, purpose, reserved_usd, school_wallet_reservation)
  values (p_agent, p_model, a.envelope, p_user, p_purpose, v_amount, v_jetons)
  returning id into v_id;
  return query select 'ok', v_id;
end;
$$;

revoke all on function public.ai_reserve_budget(text, text, uuid, integer, integer, text) from public, anon, authenticated;
grant execute on function public.ai_reserve_budget(text, text, uuid, integer, integer, text) to service_role;

-- Si l'écriture du message échoue, libère uniquement le débit élève.
-- Le coût fournisseur reste inchangé dans le journal.
create or replace function public.refund_school_wallet_reply(p_user uuid, p_usage uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.ai_usage set error_code = 'message_non_enregistre'
  where id = p_usage and user_id = p_user and school_wallet_reservation is not null
    and purpose = 'reponse' and error_code is null;
$$;
revoke all on function public.refund_school_wallet_reply(uuid, uuid) from public, anon, authenticated;
grant execute on function public.refund_school_wallet_reply(uuid, uuid) to service_role;

notify pgrst, 'reload schema';
commit;
