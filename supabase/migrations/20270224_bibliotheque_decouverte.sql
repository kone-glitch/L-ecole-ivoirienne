-- Vue découverte limitée et en lecture seule. Ne modifie ni les politiques resources
-- ou Storage, ni les publications ni les droits de téléchargement.
begin;

create or replace function public.bibliotheque_decouverte(p_ressource uuid default null)
returns table (id uuid, titre text, matiere text, body text)
language sql
stable
security definer
set search_path = ''
as $$
  with classe as (
    select p.level_id, l.code
    from public.profiles p
    join public.levels l on l.id = p.level_id
    where p.id = (select auth.uid())
      and p.role::text = 'student'
      and public.current_tier(p.id) = 'gratuit'::public.access_tier
  ), candidates as (
    select r.id, r.title::text titre, s.name::text matiere, r.body,
      r.subject_id, r.lecon_no,
      -- Tirage stable par classe : une actualisation ne révèle pas d'autres matières.
      md5(c.code || ':' || r.subject_id::text) as rang_decouverte,
      (c.code = 'TLE_A1' and s.slug = 'allemand') as allemand_a1,
      (c.code = 'TLE_A1' and s.slug = 'allemand' and lower(r.title) like 'kontakte%') as kontakte
    from classe c
    join public.resources r on r.level_id = c.level_id
    join public.level_subjects ls on ls.level_id = r.level_id and ls.subject_id = r.subject_id
    join public.subjects s on s.id = r.subject_id
    where r.published and r.publier_le is null
      and r.access_tier = 'gratuit'::public.access_tier and r.type::text = 'cours'
      and nullif(regexp_replace(r.body, '[[:space:]]', '', 'g'), '') is not null
  ), par_matiere as (
    select distinct on (subject_id) *
    from candidates
    order by subject_id, kontakte desc, lecon_no nulls last, titre, id
  ), selection as (
    select * from par_matiere
    order by allemand_a1 desc, rang_decouverte, subject_id
    limit 3
  )
  select s.id, s.titre, s.matiere, case when p_ressource is not null then s.body end
  from selection s
  where p_ressource is null or s.id = p_ressource
  order by s.allemand_a1 desc, s.rang_decouverte, s.subject_id;
$$;

revoke all on function public.bibliotheque_decouverte(uuid) from public, anon;
grant execute on function public.bibliotheque_decouverte(uuid) to authenticated;

commit;
