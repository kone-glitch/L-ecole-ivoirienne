-- Ordre d'affichage indépendant des numéros qui relient ressources, quiz et séances.
begin;
create table if not exists public.ordre_lecons (
  level_id integer not null references public.levels(id) on delete cascade,
  subject_id integer not null references public.subjects(id) on delete cascade,
  lecon_no integer not null check (lecon_no between 1 and 200),
  position integer not null check (position between 1 and 200),
  primary key (level_id, subject_id, lecon_no),
  unique (level_id, subject_id, position)
);
alter table public.ordre_lecons enable row level security;
revoke all on public.ordre_lecons from public, anon, authenticated;
grant select, insert, delete on public.ordre_lecons to service_role;

create or replace function public.ordre_lecons_regler(p_level integer, p_subject integer, p_ordre jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  if p_level is null or p_subject is null or p_level <= 0 or p_subject <= 0
     or jsonb_typeof(p_ordre) is distinct from 'array' then raise exception 'ordre invalide'; end if;
  v_count := jsonb_array_length(p_ordre);
  if v_count < 1 or v_count > 200 then raise exception 'ordre invalide'; end if;
  perform pg_advisory_xact_lock(p_level,p_subject);
  if exists (
    select 1 from jsonb_to_recordset(p_ordre) as x(lecon_no integer, position integer)
    where x.lecon_no is null or x.position is null or x.lecon_no not between 1 and 200
      or x.position not between 1 and 200 or not exists (
        select 1 from public.resources r where r.level_id=p_level and r.subject_id=p_subject
          and r.lecon_no=x.lecon_no and (r.type::text='cours' or r.cle_lecon is not null)
      )
  ) or (select count(distinct x.lecon_no) from jsonb_to_recordset(p_ordre) as x(lecon_no integer,position integer)) <> v_count
    or (select count(distinct x.position) from jsonb_to_recordset(p_ordre) as x(lecon_no integer,position integer)) <> v_count
  then raise exception 'ordre invalide'; end if;
  delete from public.ordre_lecons where level_id=p_level and subject_id=p_subject;
  insert into public.ordre_lecons (level_id,subject_id,lecon_no,position)
    select p_level,p_subject,x.lecon_no,x.position
    from jsonb_to_recordset(p_ordre) as x(lecon_no integer,position integer);
  return v_count;
end;
$$;
revoke all on function public.ordre_lecons_regler(integer,integer,jsonb) from public, anon, authenticated;
grant execute on function public.ordre_lecons_regler(integer,integer,jsonb) to service_role;
commit;
