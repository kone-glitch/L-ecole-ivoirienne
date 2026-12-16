-- LEI Spécial : 10 questions par jour au tuteur en Standard, 20 en Premium (décision du propriétaire, 16/12/2026).
-- Le nombre est celui de la formule payée. Il vaut pour la journée entière, pas pour chaque matière : le plus grand compte.
-- L'offre générale ne change pas. Tous les plafonds de dépense restent. Nécessite 20270127.
begin;

create function public.questions_par_jour(p_student uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(
    coalesce((select l.ai_questions_per_day from public.tier_limits l where l.tier = public.current_tier(p_student)), 0),
    coalesce((select max(a.questions_jour) from public.special_abonnements a
      where a.client_id = p_student and a.parcours = 'scolaire' and a.annule_le is null and now() >= a.debut and now() < a.fin), 0));
$$;

-- Compteur du jour : un élève qui paie une matière ne consomme pas la réserve commune des comptes gratuits.
create function public.questions_compteur(p_student uuid)
returns public.access_tier
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.current_tier(p_student)::text = 'gratuit' and exists (select 1 from public.special_abonnements a
      where a.client_id = p_student and a.parcours = 'scolaire' and a.annule_le is null and now() >= a.debut and now() < a.fin)
    then 'standard'::public.access_tier else public.current_tier(p_student) end;
$$;

create or replace function public.consume_ai_question(p_student uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  t access_tier; lim int; used int; cap int; global_used int;
begin
  t := questions_compteur(p_student);
  lim := questions_par_jour(p_student);

  insert into usage_daily (student_id, day) values (p_student, current_date)
    on conflict do nothing;
  select ai_questions into used from usage_daily
    where student_id = p_student and day = current_date for update;

  if used >= lim then return 'limit'; end if;

  insert into ai_global_usage (day, tier) values (current_date, t) on conflict do nothing;
  select ai_questions into global_used from ai_global_usage
    where day = current_date and tier = t for update;

  if t = 'gratuit' then
    select value into cap from app_settings where key = 'free_ai_global_daily_cap';
    if cap is not null and global_used >= cap then return 'global_limit'; end if;
  end if;

  update usage_daily set ai_questions = ai_questions + 1
    where student_id = p_student and day = current_date;
  update ai_global_usage set ai_questions = ai_questions + 1
    where day = current_date and tier = t;
  return 'ok';
end;
$$;

create or replace function public.refund_ai_question(p_student uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare t access_tier;
begin
  t := questions_compteur(p_student);
  update usage_daily set ai_questions = greatest(ai_questions - 1, 0)
    where student_id = p_student and day = current_date;
  update ai_global_usage set ai_questions = greatest(ai_questions - 1, 0)
    where day = current_date and tier = t;
end;
$$;

-- Agents LEI : même fonction qu'avant, seule la limite de questions change.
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
  if a.for_students and not m.minors_verified then
    return query select 'modele_mineurs', null::uuid; return;
  end if;
  if a.for_students and c.parental_consent_required and not public.ai_has_parental_consent(p_user) then
    return query select 'accord_parental', null::uuid; return;
  end if;
  -- Abonnement : l'offre ouvre l'agent, et sa limite de questions par jour s'applique ici,
  -- sous le même verrou que le budget (pas de dépassement par demandes simultanées).
  if a.for_students then
    if v_tier < a.min_tier then
      return query select 'abonnement', null::uuid; return;
    end if;
    -- Une tentative en erreur n'est pas décomptée à l'élève (elle reste comptée dans le budget).
    if p_purpose = 'reponse' and (select count(*) from public.ai_usage u join public.ai_agents g on g.id = u.agent_id
        where u.user_id = p_user and g.for_students and u.purpose = 'reponse'
          and u.status <> 'released' and u.error_code is null and u.created_at >= v_day)
      >= public.questions_par_jour(p_user) then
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

revoke all on function public.questions_par_jour(uuid), public.questions_compteur(uuid) from public, anon, authenticated;
grant execute on function public.questions_par_jour(uuid), public.questions_compteur(uuid) to service_role;
notify pgrst, 'reload schema';

commit;
