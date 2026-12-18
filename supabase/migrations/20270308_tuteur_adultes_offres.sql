-- Réponse générée : majorité vérifiée + offre scolaire payée, sans étendre les concours.
-- Aucun modèle ou abonnement n’est créé. Les modèles déjà actifs sont repris à part.
begin;

create table public.ai_school_adult_models (
  scope text primary key check (scope in ('standard','premium','special_standard','special_premium')),
  primary_model text references public.ai_models(id),
  fallback_model text references public.ai_models(id),
  check (primary_model is null or fallback_model is null or primary_model <> fallback_model)
);
alter table public.ai_school_adult_models enable row level security;
revoke all on table public.ai_school_adult_models from public, anon, authenticated;
grant select, update (primary_model, fallback_model) on table public.ai_school_adult_models to service_role;

insert into public.ai_school_adult_models(scope,primary_model,fallback_model)
select config.scope, p.id, s.id
from (values ('standard','standard'),('premium','premium'),('special_standard','standard'),('special_premium','premium')) config(scope,tier)
left join public.ai_tier_models t on t.tier::text=config.tier
left join public.ai_models p on p.id=t.primary_model and p.enabled
left join public.ai_models s on s.id=t.fallback_model and s.enabled;

-- Une correction de la date annule toute preuve liée à sa valeur précédente.
create function public.ai_clear_adult_proof_on_birth_date_change()
returns trigger language plpgsql set search_path=''
as $$
begin
  if new.birth_date is distinct from old.birth_date then new.adult_verified_at := null; end if;
  return new;
end;
$$;
create trigger ai_clear_adult_proof_on_birth_date_change
before update of birth_date on public.profiles
for each row execute function public.ai_clear_adult_proof_on_birth_date_change();
revoke all on function public.ai_clear_adult_proof_on_birth_date_change() from public,anon,authenticated,service_role;
revoke update (birth_date,adult_verified_at) on table public.profiles from public,anon,authenticated;

-- Le contrôle de date et l’écriture sont atomiques, en heure d’Abidjan.
create function public.ai_admin_set_student_adult(p_user uuid,p_verified boolean)
returns boolean language plpgsql security definer set search_path=''
as $$
begin
  if p_verified is null then return false; end if;
  update public.profiles p set adult_verified_at = case when p_verified then now() else null end
  where p.id=p_user and p.role::text='student' and
    (not p_verified or (p.level_id is not null and p.birth_date <= ((now() at time zone 'Africa/Abidjan')::date-interval '18 years')::date));
  return found;
end;
$$;
revoke all on function public.ai_admin_set_student_adult(uuid,boolean) from public,anon,authenticated;
grant execute on function public.ai_admin_set_student_adult(uuid,boolean) to service_role;

create function public.ai_school_model_route(p_user uuid, p_school_chapter integer)
returns table(primary_model text,fallback_model text, minimum_tier public.access_tier,adult_allowed boolean,verified_adult boolean)
language plpgsql stable security definer set search_path=''
as $$
declare
  v_level integer;
  v_adult boolean;
  v_tier public.access_tier;
  v_scope text;
  v_special text;
  v_primary text;
  v_fallback text;
begin
  select p.level_id, coalesce(p.adult_verified_at <= now()
      and p.birth_date <= ((now() at time zone 'Africa/Abidjan')::date - interval '18 years')::date,false)
    into v_level,v_adult
    from public.profiles p where p.id=p_user and p.role::text='student';
  if not found or v_level is null then
    return query select null::text,null::text,'gratuit'::public.access_tier,false,false; return;
  end if;

  v_tier := public.current_tier(p_user);
  if v_adult and v_tier::text in ('standard','premium') then
    v_scope := v_tier::text;
  elsif v_adult and v_tier::text='gratuit' and p_school_chapter is not null then
    select a.niveau into v_special
      from public.chapters ch
      join public.level_subjects ls on ls.level_id=ch.level_id and ls.subject_id=ch.subject_id
      join public.special_abonnements a on a.client_id=p_user and a.level_id=ch.level_id and a.subject_id=ch.subject_id
      where ch.id=p_school_chapter and ch.level_id=v_level and ch.validated_at is not null
        and a.parcours='scolaire' and a.annule_le is null and a.debut <= now() and a.fin > now()
        and a.niveau in ('standard','premium')
      order by case a.niveau when 'premium' then 0 else 1 end limit 1;
    if v_special is not null then v_scope := 'special_' || v_special; end if;
  end if;

  if v_scope is not null then
    select p.id,s.id into v_primary,v_fallback
      from public.ai_school_adult_models r
      left join public.ai_models p on p.id=r.primary_model and p.enabled
      left join public.ai_models s on s.id=r.fallback_model and s.enabled
      where r.scope=v_scope;
    if v_primary is not null or v_fallback is not null then
      return query select v_primary,v_fallback,coalesce(v_special::public.access_tier,v_tier),true,true; return;
    end if;
  end if;

  -- Le chemin pour les mineurs reste passif : uniquement les modèles déjà vérifiés et actifs.
  -- Une offre gratuite ne récupère jamais un modèle réservé aux adultes.
  select p.id,s.id into v_primary,v_fallback
    from public.ai_tier_models r
    left join public.ai_models p on p.id=r.primary_model and p.enabled and p.minors_verified
    left join public.ai_models s on s.id=r.fallback_model and s.enabled and s.minors_verified
    where r.tier=v_tier;
  return query select v_primary,v_fallback,coalesce(v_tier,'gratuit'::public.access_tier),false,v_adult;
end;
$$;
revoke all on function public.ai_school_model_route(uuid,integer) from public,anon,authenticated;
grant execute on function public.ai_school_model_route(uuid,integer) to service_role;

create or replace function public.ai_reserve_budget(
  p_agent text, p_model text, p_user uuid, p_input_tokens integer, p_output_tokens integer,
  p_purpose text, p_school_chapter integer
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
  v_school boolean;
  v_school_minimum public.access_tier;
  v_school_adult boolean := false;
  v_verified_adult boolean := false;
begin
  select * into c from public.ai_budget_control where singleton for update;
  if not found or not c.paid_enabled then return query select 'arret', null::uuid; return; end if;

  select * into a from public.ai_agents where id = p_agent;
  if not found or not a.enabled then return query select 'agent_inactif', null::uuid; return; end if;

  v_school := a.for_students and a.department = 'pedagogie' and a.id in ('athena','newton','sofia','hermes');
  if a.for_students and p_user is null then
    return query select 'utilisateur_requis', null::uuid; return;
  end if;
  if a.for_students then
    v_tier := public.current_tier(p_user);
    if v_school then
      select r.primary_model,r.fallback_model,r.minimum_tier,r.adult_allowed,r.verified_adult
        into a.primary_model,a.fallback_model,v_school_minimum,v_school_adult,v_verified_adult
        from public.ai_school_model_route(p_user,p_school_chapter) r;
    else
      select t.primary_model, t.fallback_model into a.primary_model, a.fallback_model
        from public.ai_tier_models t where t.tier = v_tier;
    end if;
  end if;

  select * into m from public.ai_models where id = p_model;
  if not found or not m.enabled
    or p_model is distinct from a.primary_model and p_model is distinct from a.fallback_model then
    return query select 'modele_interdit', null::uuid; return;
  end if;
  if a.for_students and not m.minors_verified
    and not (case when v_school then coalesce(v_school_adult,false) else public.profile_is_adult(p_user) end) then
    return query select 'modele_mineurs', null::uuid; return;
  end if;
  if a.for_students and c.parental_consent_required and (not v_school or not coalesce(v_verified_adult,false))
    and not public.ai_has_parental_consent(p_user) then
    return query select 'accord_parental', null::uuid; return;
  end if;
  if a.for_students then
    if (case when v_school then coalesce(v_school_minimum,v_tier) else v_tier end) < a.min_tier then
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


-- Compatibilité avec les autres agents et les versions déjà déployées : aucun chapitre n’est présumé.
create or replace function public.ai_reserve_budget(
  p_agent text, p_model text, p_user uuid, p_input_tokens integer,p_output_tokens integer,
  p_purpose text default 'reponse'
) returns table(status text,usage_id uuid)
language sql security definer set search_path=''
as $$select * from public.ai_reserve_budget(p_agent,p_model,p_user,p_input_tokens,p_output_tokens,p_purpose,null::integer)$$;
revoke all on function public.ai_reserve_budget(text,text,uuid,integer,integer,text,integer) from public,anon,authenticated;
revoke all on function public.ai_reserve_budget(text,text,uuid,integer,integer,text) from public,anon,authenticated;
grant execute on function public.ai_reserve_budget(text,text,uuid,integer,integer,text,integer) to service_role;
grant execute on function public.ai_reserve_budget(text,text,uuid,integer,integer,text) to service_role;

commit;
