-- Lecture seule : ordre officiel enregistré, variantes rédigées, quiz avec questions.
with rangs as (
  select l.id classe_id, l.code classe, s.id matiere_id, s.slug matiere, p.rang, o.lecon_no
  from public.level_subjects ls join public.levels l on l.id=ls.level_id and l.is_open
  join public.subjects s on s.id=ls.subject_id cross join generate_series(1,4) p(rang)
  left join public.ordre_lecons o on (o.level_id,o.subject_id,o.position)=(l.id,s.id,p.rang)
), ressources as (
  select level_id,subject_id,lecon_no, bool_or(published) deja_ouvert,
    count(*) filter(where type::text='cours' and nullif(regexp_replace(body,'[[:space:]]','','g'),'') is not null) cours_rediges,
    count(*) filter(where type::text='cours' and access_tier::text='gratuit' and nullif(regexp_replace(body,'[[:space:]]','','g'),'') is not null) gratuit_redige,
    count(*) filter(where publier_le is not null) dates_existantes
  from public.resources where lecon_no is not null group by 1,2,3
), quiz as (
  select q.level_id,q.subject_id,q.lecon_no,count(*) quiz_lies,
    count(*) filter(where exists (select 1 from public.quiz_questions x where x.quiz_id=q.id and x.published)) quiz_avec_questions
  from public.quiz q where q.duree_minutes is null and q.lecon_no is not null group by 1,2,3
)
select p.classe,p.matiere,p.rang,p.lecon_no,
       coalesce(r.cours_rediges,0) cours_rediges,coalesce(r.gratuit_redige,0) gratuit_redige,
       coalesce(r.deja_ouvert,false) deja_ouvert,coalesce(r.dates_existantes,0) dates_existantes,
       coalesce(q.quiz_lies,0) quiz_lies,coalesce(q.quiz_avec_questions,0) quiz_avec_questions
from rangs p left join ressources r on (r.level_id,r.subject_id,r.lecon_no)=(p.classe_id,p.matiere_id,p.lecon_no)
left join quiz q on (q.level_id,q.subject_id,q.lecon_no)=(p.classe_id,p.matiere_id,p.lecon_no)
order by p.classe,p.matiere,p.rang;
