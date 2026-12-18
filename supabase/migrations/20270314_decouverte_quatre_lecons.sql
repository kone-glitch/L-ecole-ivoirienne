-- Étend la découverte sans retirer les fiches déjà accessibles (même sans numéro).
-- Une ancienne fiche compte dans les quatre places de sa matière.
begin;

create table public.bibliotheque_decouverte_acquis (
  level_id integer not null references public.levels(id) on delete cascade,
  subject_id integer not null references public.subjects(id) on delete cascade,
  ressource_id uuid not null references public.resources(id) on delete cascade,
  primary key (level_id,subject_id)
);
alter table public.bibliotheque_decouverte_acquis enable row level security;
revoke all on public.bibliotheque_decouverte_acquis from public,anon,authenticated,service_role;

-- Photographie du catalogue déjà ouvert, sans lire de profil ni modifier publication/ordre.
with anciennes as (
  select r.id,r.level_id,r.subject_id,r.lecon_no,r.title,
    md5(l.code||':'||r.subject_id::text) cle,
    (l.code='TLE_A1' and s.slug='allemand') priorite
  from public.resources r
  join public.levels l on l.id=r.level_id
  join public.subjects s on s.id=r.subject_id
  join public.level_subjects ls on (ls.level_id,ls.subject_id)=(r.level_id,r.subject_id)
  where r.type::text='cours' and r.access_tier='gratuit' and r.published and r.publier_le is null
    and nullif(regexp_replace(r.body,'[[:space:]]','','g'),'') is not null
), une as (
  select distinct on (level_id,subject_id) *
  from anciennes order by level_id,subject_id,(priorite and lower(title) like 'kontakte%') desc,lecon_no nulls last,title,id
), trois as (
  select *, row_number() over(partition by level_id order by priorite desc,cle,subject_id) rang from une
)
insert into public.bibliotheque_decouverte_acquis select level_id,subject_id,id from trois where rang<=3;

create function public.bibliotheque_decouverte_classe(p_classe integer)
returns table (id uuid, titre text, matiere text, body text)
language sql stable security definer set search_path=''
as $$
  with numeros as (
    select distinct r.subject_id,r.lecon_no
    from public.resources r where r.level_id=p_classe and r.type::text='cours' and r.lecon_no is not null
  ), positions as (
    select n.*, row_number() over(partition by n.subject_id order by coalesce(o.position,200+n.lecon_no),n.lecon_no) position
    from numeros n left join public.ordre_lecons o
      on (o.level_id,o.subject_id,o.lecon_no)=(p_classe,n.subject_id,n.lecon_no)
  ), candidats as (
    select r.id,r.title::text titre,s.name::text matiere,r.body,r.subject_id,o.position,
      (a.ressource_id is not null) acquis,
      md5(l.code||':'||r.subject_id::text) cle,
      (l.code='TLE_A1' and s.slug='allemand') priorite
    from public.resources r
    join public.levels l on l.id=r.level_id
    join public.subjects s on s.id=r.subject_id
    join public.level_subjects ls on (ls.level_id,ls.subject_id)=(r.level_id,r.subject_id)
    left join positions o on (o.subject_id,o.lecon_no)=(r.subject_id,r.lecon_no)
    left join public.bibliotheque_decouverte_acquis a
      on (a.level_id,a.subject_id,a.ressource_id)=(r.level_id,r.subject_id,r.id)
    where r.level_id=p_classe and r.type::text='cours' and r.access_tier='gratuit'
      and r.published and r.publier_le is null
      and nullif(regexp_replace(r.body,'[[:space:]]','','g'),'') is not null
      and (o.position between 1 and 4 or a.ressource_id is not null)
      and not ((l.code='TLE_A' and s.slug='espagnol')
        or (l.code in ('TLE_A2','TLE_D') and s.slug='allemand'))
  ), matieres as (
    select subject_id,cle,priorite,bool_or(acquis) acquis
    from candidats group by subject_id,cle,priorite
    order by bool_or(acquis) desc,priorite desc,cle,subject_id limit 3
  ), variantes as (
    select distinct on (c.subject_id,c.position) c.*
    from candidats c join matieres m using(subject_id)
    order by c.subject_id,c.position,c.acquis desc,c.titre,c.id
  ), selection as (
    select v.*,row_number() over(partition by subject_id order by acquis desc,position nulls last,titre,id) as place
    from variantes v
  )
  select id,titre,matiere,body from selection where place<=4
  order by priorite desc,cle,subject_id,position nulls last,titre,id
$$;
revoke all on function public.bibliotheque_decouverte_classe(integer) from public,anon,authenticated,service_role;

create function public.bibliotheque_decouverte_pour(p_student uuid,p_ressource uuid)
returns table (id uuid, titre text, matiere text, body text)
language sql stable security definer set search_path=''
as $$
  select c.id,c.titre,c.matiere,case when p_ressource is not null then c.body end
  from public.profiles p cross join lateral public.bibliotheque_decouverte_classe(p.level_id) c
  where p.id=p_student and p.role::text='student' and public.current_tier(p.id)='gratuit'::public.access_tier
    and (p_ressource is null or c.id=p_ressource)
$$;
revoke all on function public.bibliotheque_decouverte_pour(uuid,uuid) from public,anon,authenticated,service_role;

create or replace function public.bibliotheque_decouverte(p_ressource uuid default null)
returns table (id uuid, titre text, matiere text, body text)
language sql stable security definer set search_path=''
as $$ select * from public.bibliotheque_decouverte_pour(auth.uid(),p_ressource) $$;
revoke all on function public.bibliotheque_decouverte(uuid) from public,anon;
grant execute on function public.bibliotheque_decouverte(uuid) to authenticated;

-- Validation réelle en une transaction : un accès permis ne doit jamais disparaître.
do $verifier$
begin
  if exists (
    select 1 from public.bibliotheque_decouverte_acquis a
    join public.levels l on l.id=a.level_id join public.subjects s on s.id=a.subject_id
    where not ((l.code='TLE_A' and s.slug='espagnol') or (l.code in ('TLE_A2','TLE_D') and s.slug='allemand'))
      and not exists (select 1 from public.bibliotheque_decouverte_classe(a.level_id) f where f.id=a.ressource_id)
  ) then raise exception 'Bibliothèque : une fiche gratuite déjà accessible manquerait. Mise à jour annulée.'; end if;
end
$verifier$;
commit;
