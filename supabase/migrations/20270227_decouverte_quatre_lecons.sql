-- Aperçu des quatre premiers rangs enregistrés, par matière et par classe.
-- Ne déverrouille ni leçon ni quiz. Ne change aucune règle d'accès premium.
begin;
create or replace function public.bibliotheque_decouverte(p_ressource uuid default null)
returns table (id uuid, titre text, matiere text, body text)
language sql stable security definer set search_path = ''
as $$
  with classe as (
    select p.level_id
    from public.profiles p join public.levels l on l.id=p.level_id and l.is_open
    where p.id=(select auth.uid()) and p.role::text='student'
      and public.current_tier(p.id)='gratuit'::public.access_tier
  ), selection as (
    select distinct on (o.subject_id,o.position)
      r.id, r.title::text titre, s.name::text matiere, r.body, o.position, o.subject_id
    from classe c
    join public.ordre_lecons o on o.level_id=c.level_id and o.position between 1 and 4
    join public.level_subjects ls on ls.level_id=o.level_id and ls.subject_id=o.subject_id
    join public.subjects s on s.id=o.subject_id
    join public.resources r on (r.level_id,r.subject_id,r.lecon_no)=(o.level_id,o.subject_id,o.lecon_no)
    where r.published and r.publier_le is null
      and r.access_tier='gratuit'::public.access_tier and r.type::text='cours'
      and nullif(regexp_replace(r.body,'[[:space:]]','','g'),'') is not null
    order by o.subject_id,o.position,r.title,r.id
  )
  select s.id,s.titre,s.matiere,case when p_ressource is not null then s.body end
  from selection s where p_ressource is null or s.id=p_ressource
  order by s.matiere,s.subject_id,s.position;
$$;
revoke all on function public.bibliotheque_decouverte(uuid) from public, anon;
grant execute on function public.bibliotheque_decouverte(uuid) to authenticated;
commit;
