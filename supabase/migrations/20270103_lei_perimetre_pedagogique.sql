-- LEI Intelligence : verrouillage du périmètre pédagogique des tuteurs.
-- À appliquer après 20270101. Réutilise chapters (leçons d'une classe) et level_subjects (matières autorisées).
-- Tant qu'aucune leçon n'est validée pour une classe, ses tuteurs LEI ne répondent pas.
begin;

alter table public.chapters
  add column if not exists keywords text[] not null default '{}',
  add column if not exists source_url text,
  add column if not exists validated_at timestamptz,
  add column if not exists validated_by uuid references auth.users(id) on delete set null;

-- Une leçon n'est validée qu'avec la référence du programme officiel dont elle vient.
alter table public.chapters drop constraint if exists chapters_validated_source_check;
alter table public.chapters add constraint chapters_validated_source_check
  check (validated_at is null or coalesce(source_url, '') ~ '^https://');

create index if not exists chapters_validated_level_idx
  on public.chapters (level_id) where validated_at is not null;

-- Le programme ne se modifie jamais depuis un navigateur.
revoke insert, update, delete, truncate on table public.chapters, public.level_subjects from public, anon, authenticated;

-- Refus du filtre, pour le suivi par LEADER. Aucun texte d'élève n'y est conservé.
create table public.ai_scope_refusals (
  id uuid primary key default gen_random_uuid(),
  agent_id text not null references public.ai_agents(id),
  user_id uuid references auth.users(id) on delete set null,
  reason text not null check (reason in
    ('hors_programme', 'matiere', 'contournement', 'precision', 'programme_absent', 'securite')),
  created_at timestamptz not null default now()
);
create index ai_scope_refusals_created_idx on public.ai_scope_refusals (created_at);
alter table public.ai_scope_refusals enable row level security;
revoke all on table public.ai_scope_refusals from public, anon, authenticated, service_role;
grant select, insert on table public.ai_scope_refusals to service_role;

-- Réponse générée mais non conforme : jamais affichée, non décomptée à l'élève, coût conservé.
create function public.ai_block_answer(p_usage uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  update public.ai_usage set error_code = 'hors_perimetre'
  where id = p_usage and purpose = 'reponse' and status in ('settled', 'assumed') and error_code is null
  returning true;
$$;
revoke all on function public.ai_block_answer(uuid) from public, anon, authenticated;
grant execute on function public.ai_block_answer(uuid) to service_role;

-- Synthèse pour l'administration : leçons validées par classe, refus des 7 derniers jours.
create function public.ai_scope_summary()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'classes', (select coalesce(jsonb_agg(jsonb_build_object('nom', x.name, 'lecons', x.n) order by x.id), '[]')
      from (select l.id, l.name, count(c.id) n from public.levels l
            join public.level_subjects s on s.level_id = l.id
            join public.chapters c on c.level_id = l.id and c.subject_id = s.subject_id and c.validated_at is not null
            group by l.id, l.name) x),
    'refus', (select coalesce(jsonb_object_agg(r.reason, r.n), '{}')
      from (select reason, count(*) n from public.ai_scope_refusals
            where created_at >= now() - interval '7 days' group by 1) r)
  );
$$;
revoke all on function public.ai_scope_summary() from public, anon, authenticated;
grant execute on function public.ai_scope_summary() to service_role;

commit;
