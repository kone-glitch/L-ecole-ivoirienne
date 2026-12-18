-- À lancer uniquement sur une base Supabase locale jetable, jamais dans les migrations.
begin;
do $pilote$
declare eleve uuid;
begin
  select u.id into eleve from auth.users u
    join public.profiles e on e.id = u.id
    join auth.users p on p.id = e.parent_id
    join public.profiles pp on pp.id = p.id
    where u.email = 'eleve-troisieme@lei-pilote.invalid'
      and p.email = 'parent-troisieme@lei-pilote.invalid'
      and e.role = 'student' and e.level_id = 5 and pp.role = 'parent';
  if eleve is null or exists (select 1 from public.profiles where role = 'student' and id <> eleve) then
    raise exception 'Seul le compte fictif de 3e lié au parent fictif doit exister comme élève.';
  end if;
  if public.current_tier(eleve) is distinct from 'gratuit'::public.access_tier then
    raise exception 'Le compte de recette doit être Gratuit.';
  end if;
  if not exists (select 1 from public.chapters where level_id=5 and subject_id=1 and validated_at is not null)
     or not exists (select 1 from public.level_subjects where level_id=5 and subject_id=1) then
    raise exception 'Préparer et valider une leçon locale de maths de 3e.';
  end if;
  insert into public.ai_models(id, name, provider, input_usd_per_m, output_usd_per_m,
    context_length, max_input_tokens, enabled, minors_verified, terms_note, prices_checked_at)
  values ('local/qwen3-4b-maths-3e', 'Qwen local recette', 'local', 0, 0, 4096, 3500, true, true,
    'Base de recette isolée uniquement ; aucune attestation pour la production.', current_date);
  update public.ai_tier_models set primary_model='local/qwen3-4b-maths-3e', fallback_model=null where tier='gratuit';
  update public.ai_agents set ready=true, enabled=true where id='athena';
  update public.ai_budget_control set paid_enabled=true, parental_consent_required=true where singleton;
  update public.tier_limits set school_tokens_per_day=8000 where tier='gratuit';
  raise notice 'UUID fictif à renseigner dans LEI_PILOTE_ELEVE : %', eleve;
end
$pilote$;
commit;
