-- Découverte : trois matières stables, positions 1 à 4, sans publier les leçons verrouillées.
begin;

create or replace function public.bibliotheque_decouverte(p_ressource uuid default null)
returns table (id uuid, titre text, matiere text, body text)
language sql stable security definer set search_path = ''
as $$
  with classe as (
    select p.level_id, l.code
    from public.profiles p
    join public.levels l on l.id = p.level_id
    where p.id = (select auth.uid()) and p.role::text = 'student'
      and public.current_tier(p.id) = 'gratuit'::public.access_tier
  ), numeros as (
    select distinct r.level_id,r.subject_id,r.lecon_no
    from classe c join public.resources r on r.level_id=c.level_id
    where r.subject_id is not null and r.lecon_no is not null
  ), positions as (
    select n.*, row_number() over (partition by n.level_id,n.subject_id
      order by coalesce(o.position,200+n.lecon_no),n.lecon_no) as position
    from numeros n left join public.ordre_lecons o
      on (o.level_id,o.subject_id,o.lecon_no)=(n.level_id,n.subject_id,n.lecon_no)
  ), candidates as (
    select r.id, r.title::text as titre, s.name::text as matiere, r.body,
      r.subject_id, r.lecon_no, o.position,
      r.published, r.publier_le,
      md5(c.code || ':' || r.subject_id::text) as rang_matiere,
      (c.code = 'TLE_A1' and s.slug = 'allemand') as allemand_a1
    from classe c
    join public.resources r on r.level_id = c.level_id
    join public.level_subjects ls on ls.level_id = r.level_id and ls.subject_id = r.subject_id
    join public.subjects s on s.id = r.subject_id
    join positions o on (o.level_id,o.subject_id,o.lecon_no)=(r.level_id,r.subject_id,r.lecon_no)
    where r.access_tier = 'gratuit'::public.access_tier and r.type::text = 'cours'
      and o.position between 1 and 4
      and nullif(regexp_replace(r.body, '[[:space:]]', '', 'g'), '') is not null
      and not ((c.code='TLE_A' and s.slug='espagnol')
        or (c.code in ('TLE_A2','TLE_D') and s.slug='allemand'))
  ), matieres as (
    select distinct subject_id, rang_matiere, allemand_a1 from candidates
    order by allemand_a1 desc, rang_matiere, subject_id limit 3
  ), lecons as (
    select distinct on (r.subject_id,r.position) r.*
    from candidates r join matieres m using(subject_id)
    where r.published and r.publier_le is null
    order by r.subject_id,r.position,r.lecon_no,r.titre,r.id
  )
  select l.id,l.titre,l.matiere,case when p_ressource is not null then l.body end
  from lecons l
  where p_ressource is null or l.id=p_ressource
  order by l.allemand_a1 desc,l.rang_matiere,l.subject_id,l.position,l.id;
$$;

revoke all on function public.bibliotheque_decouverte(uuid) from public, anon;
grant execute on function public.bibliotheque_decouverte(uuid) to authenticated;
commit;
