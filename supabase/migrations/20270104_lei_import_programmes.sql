-- LEI Intelligence : propositions de programmes lues sur Clair, puis validées par l'administrateur principal.
-- À appliquer après 20270103. Une proposition n'a aucun effet sur les tuteurs avant sa validation.
begin;

create table public.ai_programme_proposals (
  level_id integer not null references public.levels(id) on delete cascade,
  subject_id integer not null references public.subjects(id) on delete cascade,
  position integer not null check (position > 0),
  title text not null check (char_length(title) between 3 and 200),
  keywords text[] not null default '{}',
  source_url text not null check (source_url ~ '^https://'),
  imported_at timestamptz not null default now(),
  primary key (level_id, subject_id, position)
);
create unique index ai_programme_proposals_title_idx
  on public.ai_programme_proposals (level_id, subject_id, lower(title));
alter table public.ai_programme_proposals enable row level security;
revoke all on table public.ai_programme_proposals from public, anon, authenticated, service_role;

-- Remplace toutes les propositions par le contenu du dernier fichier lu.
create function public.ai_programme_import(p_lecons jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_n integer;
begin
  if jsonb_typeof(p_lecons) is distinct from 'array' or jsonb_array_length(p_lecons) = 0 then
    raise exception 'Liste de leçons vide.';
  end if;
  lock table public.ai_programme_proposals in exclusive mode;
  delete from public.ai_programme_proposals where true;
  insert into public.ai_programme_proposals (level_id, subject_id, position, title, keywords, source_url)
  select x.level_id, x.subject_id, x.position, x.title, coalesce(x.keywords, '{}'), x.source_url
  from jsonb_to_recordset(p_lecons)
    as x(level_id integer, subject_id integer, position integer, title text, keywords text[], source_url text);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- Empreinte d'une proposition : la validation porte exactement sur ce que l'administrateur a vu.
create function public.ai_programme_fingerprint(p_level integer, p_subject integer)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select md5(jsonb_agg(jsonb_build_array(p.position, p.title, p.keywords, p.source_url) order by p.position)::text)
  from public.ai_programme_proposals p where p.level_id = p_level and p.subject_id = p_subject;
$$;

-- État par classe et matière : proposition de Clair comparée au programme validé.
create function public.ai_programme_state()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with valides as (
    select *, lower(title) cle from public.chapters where validated_at is not null
  ), propositions as (
    select *, lower(title) cle from public.ai_programme_proposals
  ), lignes as (
    select coalesce(p.level_id, c.level_id) level_id, coalesce(p.subject_id, c.subject_id) subject_id,
      coalesce(p.position, c.position) position, coalesce(p.title, c.title) title,
      coalesce(p.keywords, c.keywords) keywords, coalesce(p.source_url, c.source_url) source_url,
      p.level_id is not null proposee, c.id is not null validee,
      case when c.id is null then 'nouvelle' when p.level_id is null then 'retiree'
        when (p.title, p.position, p.keywords, p.source_url)
          is distinct from (c.title, c.position, c.keywords, c.source_url) then 'modifiee'
        else 'identique' end statut
    from propositions p
    full join valides c on c.level_id = p.level_id and c.subject_id = p.subject_id and c.cle = p.cle
  )
  select coalesce(jsonb_agg(g.ligne order by g.level_id, g.subject_id), '[]') from (
    select l.level_id, l.subject_id, jsonb_build_object(
      'level_id', l.level_id, 'subject_id', l.subject_id, 'classe', n.name, 'matiere', s.name,
      'valides', count(*) filter (where l.validee),
      'proposees', count(*) filter (where l.proposee),
      'empreinte', public.ai_programme_fingerprint(l.level_id, l.subject_id),
      'lecons', jsonb_agg(jsonb_build_object('titre', l.title, 'mots', l.keywords, 'source', l.source_url,
        'statut', l.statut) order by l.position, l.title)
    ) ligne
    from lignes l join public.levels n on n.id = l.level_id join public.subjects s on s.id = l.subject_id
    group by l.level_id, l.subject_id, n.name, s.name
  ) g;
$$;

create function public.ai_programme_validate(p_level integer, p_subject integer, p_fingerprint text, p_admin uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  lock table public.ai_programme_proposals in exclusive mode;
  if public.ai_programme_fingerprint(p_level, p_subject) is null then return 'absente'; end if;
  if public.ai_programme_fingerprint(p_level, p_subject) is distinct from p_fingerprint then return 'changee'; end if;

  -- Une leçon retirée perd sa validation ; elle n'est pas supprimée, des conversations peuvent y renvoyer.
  update public.chapters c set validated_at = null, validated_by = null
  where c.level_id = p_level and c.subject_id = p_subject and c.validated_at is not null
    and not exists (select 1 from public.ai_programme_proposals p
      where p.level_id = p_level and p.subject_id = p_subject and lower(p.title) = lower(c.title));

  update public.chapters c set position = p.position, title = p.title, keywords = p.keywords,
    source_url = p.source_url, validated_at = now(), validated_by = p_admin
  from public.ai_programme_proposals p
  where p.level_id = p_level and p.subject_id = p_subject
    and c.level_id = p_level and c.subject_id = p_subject and lower(c.title) = lower(p.title);

  insert into public.chapters (level_id, subject_id, position, title, keywords, source_url, validated_at, validated_by)
  select p.level_id, p.subject_id, p.position, p.title, p.keywords, p.source_url, now(), p_admin
  from public.ai_programme_proposals p
  where p.level_id = p_level and p.subject_id = p_subject
    and not exists (select 1 from public.chapters c
      where c.level_id = p_level and c.subject_id = p_subject and lower(c.title) = lower(p.title));

  -- La matière devient autorisée pour la classe. Coefficient neutre : les tuteurs ne l'utilisent pas.
  insert into public.level_subjects (level_id, subject_id, coefficient)
  select p_level, p_subject, 1
  where not exists (select 1 from public.level_subjects s where s.level_id = p_level and s.subject_id = p_subject);
  return 'ok';
end;
$$;

-- Suspend une matière : ses leçons ne sont plus acceptées par les tuteurs. Rien n'est supprimé.
create function public.ai_programme_suspend(p_level integer, p_subject integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_n integer;
begin
  update public.chapters set validated_at = null, validated_by = null
  where level_id = p_level and subject_id = p_subject and validated_at is not null;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.ai_programme_import(jsonb) from public, anon, authenticated;
revoke all on function public.ai_programme_fingerprint(integer, integer) from public, anon, authenticated;
revoke all on function public.ai_programme_state() from public, anon, authenticated;
revoke all on function public.ai_programme_validate(integer, integer, text, uuid) from public, anon, authenticated;
revoke all on function public.ai_programme_suspend(integer, integer) from public, anon, authenticated;
grant execute on function public.ai_programme_import(jsonb) to service_role;
grant execute on function public.ai_programme_state() to service_role;
grant execute on function public.ai_programme_validate(integer, integer, text, uuid) to service_role;
grant execute on function public.ai_programme_suspend(integer, integer) to service_role;

commit;
