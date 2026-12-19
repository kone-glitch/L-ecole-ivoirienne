begin;
-- Uniquement des notes ; jamais les questions privées, réponses ou corrigés.
create function public.carnet_parcours_notes(p_eleve uuid)
returns table(id text,type text,titre text,matiere text,points numeric,maximum numeric,date timestamptz)
language sql stable security definer set search_path='' as $$
  with autorise as (
    select e.id from public.profiles e where e.id=p_eleve and e.role::text='student'
      and (e.id=auth.uid() or (e.parent_id=auth.uid() and exists (
        select 1 from public.profiles p where p.id=auth.uid() and p.role::text='parent')))
  ), derniers as (
    select distinct on (coalesce(a.quiz_id::text,a.id::text))
      a.id,a.quiz_id,a.quiz_title,a.score,a.total,a.examen,a.subject_id,a.created_at
    from autorise e join public.quiz_attempts a on a.student_id=e.id
    where a.total>0 and a.score between 0 and a.total
      and (a.visible_le is null or a.visible_le<=now())
    order by coalesce(a.quiz_id::text,a.id::text),a.created_at desc,a.id desc
  )
  select 'quiz-'||a.id,
    case when a.examen is true and q.giga is true then 'grand_examen'
      when a.examen is true then 'examen_blanc' else 'quiz' end,
    coalesce(a.quiz_title,'Évaluation')::text,coalesce(m.name,'Autres')::text,a.score::numeric,a.total::numeric,a.created_at
  from derniers a left join public.quiz q on q.id=a.quiz_id left join public.subjects m on m.id=a.subject_id
  union all
  select 'devoir-'||d.ressource_id,'devoir',r.title::text,coalesce(m.name,'Autres')::text,d.note,20::numeric,d.rendu_le
  from autorise e join public.parcours_lecons_devoirs_rendus d on d.eleve_id=e.id
    join public.resources r on r.id=d.ressource_id left join public.subjects m on m.id=r.subject_id;
$$;
revoke all on function public.carnet_parcours_notes(uuid) from public,anon,service_role;
grant execute on function public.carnet_parcours_notes(uuid) to authenticated;
commit;
