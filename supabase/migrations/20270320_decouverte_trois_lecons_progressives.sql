begin;
-- Une fiche n'est gratuite que dans le parcours Standard officiel.
-- Les anciennes fiches hors parcours ne contournent pas le verrou.
create or replace function public.bibliotheque_decouverte_pour(p_student uuid,p_ressource uuid)
returns table (id uuid,titre text,matiere text,body text)
language sql stable security definer set search_path='' as $$
  with eleve as (
    select p.id,p.level_id
    from public.profiles p
    where p.id=p_student and p.role::text='student'
      and public.current_tier(p.id)='gratuit'::public.access_tier
  ), lecons as (
    select c.id,c.titre,c.matiere,c.body,r.subject_id,o.position,q.id as quiz_id
    from eleve e
    cross join lateral public.bibliotheque_decouverte_classe(e.level_id) c
    join public.resources r on r.id=c.id and r.level_id=e.level_id
    join public.ordre_lecons o on (o.level_id,o.subject_id,o.lecon_no)=(r.level_id,r.subject_id,r.lecon_no)
    join public.parcours_lecons pl on pl.ressource_id=r.id and pl.publication_effective<=now()
    join public.quiz q on q.id=pl.quiz_id
      and (q.level_id,q.subject_id,q.lecon_no)=(r.level_id,r.subject_id,r.lecon_no)
    where o.position between 1 and 3
      and r.type::text='cours' and r.access_tier='standard'::public.access_tier and r.published
      and (r.publier_le is null or r.publier_le<=now())
      and q.offre='standard'::public.access_tier and q.published and q.chrono_secondes=600
      and q.duree_minutes is null and not q.giga
  ), remis as (
    select distinct l.subject_id,l.position
    from lecons l
    join public.quiz_chrono_sessions s on s.quiz_id=l.quiz_id and s.student_id=p_student
    join public.quiz_attempts a on a.id=s.attempt_id and a.student_id=s.student_id
      and a.quiz_id=s.quiz_id and a.quiz_chrono_session_id=s.id
  )
  select l.id,l.titre,l.matiere,case when p_ressource is not null then l.body end
  from lecons l
  where (p_ressource is null or l.id=p_ressource)
    and (select count(*) from remis x where x.subject_id=l.subject_id and x.position<l.position)=l.position-1
  order by l.matiere,l.position,l.id
$$;
revoke all on function public.bibliotheque_decouverte_pour(uuid,uuid) from public,anon,authenticated,service_role;
commit;
