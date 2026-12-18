-- Catalogue seul, lecture seule : ne contient aucun compte ou document d'élève.
-- Contrôle des correspondances avant mise en ligne.
with souhaits (classe, matiere, proposee) as (values
  ('TLE_A','allemand',true), ('TLE_A','espagnol',false),
  ('TLE_A1','allemand',true),
  ('TLE_A2','allemand',false), ('TLE_A2','espagnol',true), ('TLE_D','allemand',false)
)
select v.classe, v.matiere, v.proposee as attendu,
  case when l.id is null then 'classe absente'
       when s.id is null then 'matière absente'
       when (x.level_id is not null)=v.proposee then 'conforme'
       when v.proposee then 'lien à valider avant ajout'
       else 'lien ancien présent, masqué par la règle de l’école' end as etat
from souhaits v
left join public.levels l on upper(l.code)=v.classe
left join public.subjects s on lower(s.slug)=v.matiere
left join public.level_subjects x on (x.level_id,x.subject_id)=(l.id,s.id)
order by v.classe,v.matiere;

select l.code as classe, l.is_open as ouverte, count(s.id) as matieres,
  coalesce(string_agg(s.slug, ', ' order by s.slug),'') as liens_configures
from public.levels l left join public.level_subjects x on x.level_id=l.id
left join public.subjects s on s.id=x.subject_id
group by l.id,l.code,l.is_open order by l.code;
