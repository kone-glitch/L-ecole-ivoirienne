-- Lecture seule : progression des quatre premiers cours par série, matière et offre.
-- Seuls des compteurs de contenus sont renvoyés, jamais des dossiers élèves.
with numeros as (
  select distinct r.level_id,r.subject_id,r.lecon_no
  from public.resources r join public.levels l on l.id=r.level_id and l.is_open
  join public.level_subjects ls on (ls.level_id,ls.subject_id)=(r.level_id,r.subject_id)
  join public.subjects s on s.id=r.subject_id
  where r.lecon_no is not null
    and not ((l.code='TLE_A' and s.slug='espagnol')
          or (l.code in ('TLE_A2','TLE_D') and s.slug='allemand'))
), positions as (
  select n.*,row_number() over (partition by n.level_id,n.subject_id
    order by coalesce(o.position,200+n.lecon_no),n.lecon_no) rang
  from numeros n left join public.ordre_lecons o
    on (o.level_id,o.subject_id,o.lecon_no)=(n.level_id,n.subject_id,n.lecon_no)
), quatre as (
  select p.*,t.tier,
    exists (select 1 from public.resources r
      where (r.level_id,r.subject_id,r.lecon_no)=(p.level_id,p.subject_id,p.lecon_no)
        and r.type::text='cours' and r.access_tier::text=t.tier
        and nullif(regexp_replace(r.body,'[[:space:]]','','g'),'') is not null) as cours_present,
    exists (select 1 from public.resources r
      where (r.level_id,r.subject_id,r.lecon_no)=(p.level_id,p.subject_id,p.lecon_no)
        and r.type::text='cours' and r.access_tier::text=t.tier and r.published
        and nullif(regexp_replace(r.body,'[[:space:]]','','g'),'') is not null) as cours_visible,
    exists (select 1 from public.quiz q
      where (q.level_id,q.subject_id,q.lecon_no)=(p.level_id,p.subject_id,p.lecon_no)
        and q.offre::text=t.tier and q.duree_minutes is null and q.published) as quiz_visible
  from positions p cross join (values('gratuit'),('standard'),('premium')) t(tier) where p.rang<=4
)
select l.code,s.slug,q.tier,count(*) positions_configurees,
  count(*) filter(where cours_present) textes,
  count(*) filter(where cours_visible) textes_ouverts,
  count(*) filter(where quiz_visible) quiz_ouverts
from quatre q join public.levels l on l.id=q.level_id join public.subjects s on s.id=q.subject_id
group by l.code,s.slug,q.tier order by l.code,s.slug,q.tier;
