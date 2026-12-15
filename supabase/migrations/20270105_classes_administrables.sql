-- Classes, séries et matières gérées depuis l'administration.
-- À appliquer AVANT de déployer le code qui lit levels.is_open.
-- Les classes ouvertes aujourd'hui (BEPC et BAC) le restent ; aucune autre n'est ouverte ici.
begin;

alter table public.levels
  add column if not exists is_open boolean,
  add column if not exists position smallint;
update public.levels set is_open = exam::text in ('BEPC', 'BAC') where is_open is null;
update public.levels set position = case
    when code = 'CM2' then 10 when code = '6EME' then 20 when code = '5EME' then 30
    when code like '4EME%' then 40 when code like '3EME%' then 50 when code like '2NDE%' then 60
    when code like '1ERE%' then 70 when code like 'TLE%' then 80 else 90 end
  where position is null;
alter table public.levels
  alter column is_open set default false, alter column is_open set not null,
  alter column position set default 90, alter column position set not null;
create unique index if not exists levels_code_unique_idx on public.levels (upper(code));
create unique index if not exists subjects_slug_unique_idx on public.subjects (lower(slug));

-- Seul le serveur modifie les classes et les matières.
revoke insert, update, delete, truncate on table public.levels, public.subjects, public.level_subjects
  from public, anon, authenticated;

-- Un élève ne peut rejoindre qu'une classe ouverte. Les élèves déjà inscrits ne sont pas concernés.
create or replace function public.check_student_level_open()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role::text = 'student' and new.level_id is not null
    and (tg_op = 'INSERT' or new.level_id is distinct from old.level_id)
    and not exists (select 1 from public.levels l where l.id = new.level_id and l.is_open) then
    raise exception 'level_closed: cette classe n''est pas ouverte aux inscriptions.';
  end if;
  return new;
end;
$$;
revoke all on function public.check_student_level_open() from public, anon, authenticated;
drop trigger if exists profiles_student_level_open on public.profiles;
create trigger profiles_student_level_open
before insert or update of level_id on public.profiles
for each row execute function public.check_student_level_open();

-- Ajoute une série. Année, code et examen sont déduits ensemble pour rester cohérents avec Clair.
create or replace function public.admin_add_series(p_year text, p_series text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_series text := upper(trim(coalesce(p_series, '')));
  v_name text;
  v_position smallint;
begin
  select a.nom, a.rang into v_name, v_position from (values
    ('4EME', 'Quatrième', 40), ('3EME', 'Troisième', 50), ('2NDE', 'Seconde', 60),
    ('1ERE', 'Première', 70), ('TLE', 'Terminale', 80)) as a(code, nom, rang) where a.code = p_year;
  if v_name is null or v_series !~ '^[A-Z][A-Z0-9]{0,5}$' then return 'invalide'; end if;

  lock table public.levels in share row exclusive mode;
  if exists (select 1 from public.levels where upper(code) = p_year || '_' || v_series) then return 'existe'; end if;
  insert into public.levels (id, code, name, cycle, exam, is_open, position)
  overriding system value
  select coalesce(max(id), 0) + 1, p_year || '_' || v_series, v_name || ' ' || v_series,
    case when p_year in ('4EME', '3EME') then 'college' else 'lycee' end,
    (case p_year when '3EME' then 'BEPC' when 'TLE' then 'BAC' else 'AUCUN' end)::public.exam_type,
    false, v_position
  from public.levels;
  return 'ok';
end;
$$;

create or replace function public.admin_add_subject(p_name text, p_slug text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if char_length(trim(coalesce(p_name, ''))) not between 2 and 60
    or coalesce(p_slug, '') !~ '^[a-z][a-z0-9-]{1,29}$' then return 'invalide'; end if;
  lock table public.subjects in share row exclusive mode;
  if exists (select 1 from public.subjects where lower(slug) = p_slug or lower(name) = lower(trim(p_name))) then
    return 'existe';
  end if;
  insert into public.subjects (id, slug, name) overriding system value
  select coalesce(max(id), 0) + 1, p_slug, trim(p_name) from public.subjects;
  return 'ok';
end;
$$;

-- Remplace la liste des matières d'une classe en une seule opération, coefficients conservés.
create or replace function public.admin_set_level_subjects(p_level integer, p_subjects integer[])
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.levels where id = p_level for update;
  if not found or p_subjects is null
    or exists (select 1 from unnest(p_subjects) s where s is null or s not in (select id from public.subjects)) then
    return 'invalide';
  end if;
  delete from public.level_subjects where level_id = p_level and subject_id <> all (p_subjects);
  insert into public.level_subjects (level_id, subject_id, coefficient)
  select distinct p_level, s, 1 from unnest(p_subjects) s
  where not exists (select 1 from public.level_subjects x where x.level_id = p_level and x.subject_id = s);
  return 'ok';
end;
$$;

-- Vue d'ensemble : ce que contient réellement chaque classe avant de l'ouvrir.
create or replace function public.admin_levels_overview()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id, 'code', l.code, 'name', l.name, 'exam', l.exam, 'is_open', l.is_open,
    'matieres', (select coalesce(jsonb_agg(s.subject_id), '[]') from public.level_subjects s where s.level_id = l.id),
    'eleves', (select count(*) from public.profiles p where p.level_id = l.id and p.role::text = 'student'),
    'fiches', (select count(*) from public.ai_knowledge k where k.level_id = l.id and k.active),
    'ressources', (select count(*) from public.resources r where r.level_id = l.id and r.published)
  ) order by l.position, l.name), '[]') from public.levels l;
$$;

revoke all on function public.admin_add_series(text, text) from public, anon, authenticated;
revoke all on function public.admin_add_subject(text, text) from public, anon, authenticated;
revoke all on function public.admin_set_level_subjects(integer, integer[]) from public, anon, authenticated;
revoke all on function public.admin_levels_overview() from public, anon, authenticated;
grant execute on function public.admin_add_series(text, text) to service_role;
grant execute on function public.admin_add_subject(text, text) to service_role;
grant execute on function public.admin_set_level_subjects(integer, integer[]) to service_role;
grant execute on function public.admin_levels_overview() to service_role;

commit;
