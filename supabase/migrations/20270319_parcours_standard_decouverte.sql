begin;

-- Préserve la découverte historique. Les nouveaux parcours Standard ne prennent
-- jamais un rang manquant et ne deviennent pas des lignes "gratuit".
alter function public.bibliotheque_decouverte_classe(integer) rename to bibliotheque_decouverte_legacy_classe;
create function public.bibliotheque_decouverte_classe(p_classe integer)
returns table (id uuid, titre text, matiere text, body text)
language sql stable security definer set search_path='' as $$
  with standard as (
    select distinct on (r.subject_id,o.position)
      r.id,r.title::text as titre,s.name::text as matiere,r.body,r.subject_id,o.position
    from public.resources r
    join public.parcours_lecons pl on pl.ressource_id=r.id
    join public.quiz q on q.id=pl.quiz_id and (q.level_id,q.subject_id,q.lecon_no)=(r.level_id,r.subject_id,r.lecon_no)
    join public.ordre_lecons o on (o.level_id,o.subject_id,o.lecon_no)=(r.level_id,r.subject_id,r.lecon_no)
    join public.level_subjects ls on (ls.level_id,ls.subject_id)=(r.level_id,r.subject_id)
    join public.levels l on l.id=r.level_id
    join public.subjects s on s.id=r.subject_id
    where r.level_id=p_classe and o.position between 1 and 4
      and r.type::text='cours' and r.access_tier='standard' and r.published
      and (r.publier_le is null or r.publier_le<=now()) and pl.publication_effective<=now()
      and nullif(regexp_replace(r.body,'[[:space:]]','','g'),'') is not null
      and q.offre::text='standard' and q.published and q.chrono_secondes=600 and q.duree_minutes is null and not q.giga
      and (select count(*) from public.quiz_questions qq where qq.quiz_id=q.id and qq.published)=10
      and not ((l.code='TLE_A' and s.slug='espagnol') or (l.code in ('TLE_A2','TLE_D') and s.slug='allemand'))
    order by r.subject_id,o.position,r.id
  ), tout as (
    select id,titre,matiere,body,position from standard
    union all
    select d.id,d.titre,d.matiere,d.body,null::integer
    from public.bibliotheque_decouverte_legacy_classe(p_classe) d
    where not exists(select 1 from standard s where s.id=d.id)
  )
  select id,titre,matiere,body from tout order by matiere,position nulls last,titre,id
$$;
revoke all on function public.bibliotheque_decouverte_classe(integer) from public,anon,authenticated,service_role;

-- Rebind the wrapper explicitly after renaming its former implementation.
create or replace function public.bibliotheque_decouverte_pour(p_student uuid,p_ressource uuid)
returns table (id uuid,titre text,matiere text,body text)
language sql stable security definer set search_path='' as $$
  select c.id,c.titre,c.matiere,case when p_ressource is not null then c.body end
  from public.profiles p cross join lateral public.bibliotheque_decouverte_classe(p.level_id) c
  where p.id=p_student and p.role::text='student' and public.current_tier(p.id)='gratuit'::public.access_tier
    and (p_ressource is null or c.id=p_ressource)
$$;

create or replace function public.quiz_chrono_autorise(p_student uuid,p_quiz uuid) returns boolean
language sql stable security definer set search_path=''
as $$
  select exists (
    select 1 from public.quiz q
    join public.profiles p on p.id=p_student and p.role::text='student' and p.level_id=q.level_id
    where q.id=p_quiz and q.published and q.chrono_secondes is not null
      and q.duree_minutes is null and not q.giga
      and exists(select 1 from public.quiz_questions qq where qq.quiz_id=q.id and qq.published)
      and (
        (q.offre='standard'::public.access_tier and exists(
          select 1 from public.parcours_lecons pl
          join lateral public.bibliotheque_decouverte_pour(p_student,pl.ressource_id) d on d.id=pl.ressource_id
          join public.resources r on r.id=d.id and r.access_tier='standard'
          join public.parcours_lecons_progression f on f.ressource_id=r.id and f.eleve_id=p_student
          where pl.quiz_id=q.id and (r.level_id,r.subject_id,r.lecon_no)=(q.level_id,q.subject_id,q.lecon_no)
            and pl.publication_effective<=now() and f.fin_3 is not null
        ))
        or
        (public.examen_autorise(p_student,q.subject_id,q.offre) and exists(
          select 1 from public.resources r
          join public.level_subjects ls on (ls.level_id,ls.subject_id)=(r.level_id,r.subject_id)
          where (r.level_id,r.subject_id,r.lecon_no)=(q.level_id,q.subject_id,q.lecon_no)
            and r.type::text='cours' and r.published and r.publier_le is null
            and public.examen_autorise(p_student,r.subject_id,r.access_tier)
            and nullif(regexp_replace(r.body,'[[:space:]]','','g'),'') is not null))
        or (not exists(select 1 from public.parcours_lecons pl where pl.quiz_id=q.id)
          and q.offre='gratuit'::public.access_tier and q.lecon_no is not null and exists (
          select 1 from public.bibliotheque_decouverte_pour(p_student,null) d
          join public.resources r on r.id=d.id
          where (r.level_id,r.subject_id,r.lecon_no)=(q.level_id,q.subject_id,q.lecon_no)
        ))
      )
  )
$$;

create or replace function public.quiz_chrono_de_cours(p_ressource uuid) returns uuid
language sql stable security definer set search_path=''
as $$
  select coalesce((
    select q.id from public.parcours_lecons pl
    join public.quiz q on q.id=pl.quiz_id
    join public.resources r on r.id=pl.ressource_id and (r.level_id,r.subject_id,r.lecon_no)=(q.level_id,q.subject_id,q.lecon_no)
    join public.parcours_lecons_progression f on f.ressource_id=r.id and f.eleve_id=auth.uid() and f.fin_3 is not null
    where pl.ressource_id=p_ressource and pl.publication_effective<=now()
      and r.published and r.type::text='cours' and (r.publier_le is null or r.publier_le<=now())
      and q.chrono_secondes=600 and (select count(*) from public.quiz_questions qq where qq.quiz_id=q.id and qq.published)=10
      and (q.offre::text=r.access_tier::text or (q.offre::text='gratuit' and r.access_tier::text='standard'))
      and public.quiz_chrono_autorise(auth.uid(),q.id)
      and (q.ouvre_le is null or q.ouvre_le<=now()) and (q.ferme_le is null or q.ferme_le>now())
  ), (
  select q.id from public.resources r
  join public.quiz q on (q.level_id,q.subject_id,q.lecon_no)=(r.level_id,r.subject_id,r.lecon_no)
  join public.profiles p on p.id=auth.uid() and p.role::text='student' and p.level_id=r.level_id
  join public.level_subjects ls on (ls.level_id,ls.subject_id)=(q.level_id,q.subject_id)
  join public.levels l on l.id=q.level_id
  join public.subjects m on m.id=q.subject_id
  where not exists(select 1 from public.parcours_lecons pl where pl.ressource_id=p_ressource or pl.quiz_id=q.id)
    and r.id=p_ressource and r.type::text='cours' and r.published
    and (r.publier_le is null or r.publier_le<=now())
    and nullif(regexp_replace(r.body,'[[:space:]]','','g'),'') is not null
    and not ((l.code='TLE_A' and m.slug='espagnol') or (l.code in ('TLE_A2','TLE_D') and m.slug='allemand'))
    and (public.current_tier(p.id) in ('standard'::public.access_tier,'premium'::public.access_tier)
      or exists(select 1 from public.bibliotheque_decouverte_pour(p.id,r.id)))
    and (r.access_tier!='premium'::public.access_tier or public.current_tier(p.id)='premium'::public.access_tier)
    and exists (
      select 1 from (
        select n.lecon_no,row_number() over(order by coalesce(o.position,200+n.lecon_no),n.lecon_no) as position
        from (select distinct x.lecon_no from public.resources x
            where x.level_id=r.level_id and x.subject_id=r.subject_id and x.lecon_no is not null) n
        left join public.ordre_lecons o on (o.level_id,o.subject_id,o.lecon_no)=(r.level_id,r.subject_id,n.lecon_no)
      ) positions where positions.lecon_no=r.lecon_no and positions.position between 1 and 4
    )
    and public.quiz_chrono_autorise(p.id,q.id)
    and (q.ouvre_le is null or q.ouvre_le<=now()) and (q.ferme_le is null or q.ferme_le>now())
  order by case when public.current_tier(p.id)=q.offre then 0 else 1 end,q.id
  limit 1))
$$;

create or replace function public.quiz_chrono_noter(p_session uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare
  s public.quiz_chrono_sessions;
  q jsonb;
  rep jsonb;
  choix jsonb;
  corr integer;
  choisi integer;
  note numeric := 0;
  maximum numeric := 0;
  valeur numeric;
  detail jsonb := '[]'::jsonb;
  a uuid;
  bareme integer;
begin
  select * into s from public.quiz_chrono_sessions where id=p_session for update;
  if not found then return null; end if;
  if s.attempt_id is not null then return s.attempt_id; end if;
  for q in select value from jsonb_array_elements(s.questions) loop
    rep := s.reponses->(q->>'id');
    valeur := (q->>'points')::numeric;
    maximum := maximum + valeur;
    choix := q->'choices';
    corr := (q->>'correct')::integer;
    choisi := null;
    if jsonb_typeof(q->'variantes')='array' then
      choix := jsonb_build_array(q->'variantes'->>0);
      corr := 0;
      if rep is not null then
        if exists(select 1 from jsonb_array_elements_text(q->'variantes') v
          where public.quiz_chrono_normaliser(v)=public.quiz_chrono_normaliser(rep#>>'{}')) then choisi:=0;
        else choisi:=1; choix:=choix||jsonb_build_array(rep#>>'{}'); end if;
      end if;
    elsif rep is not null then choisi:=(rep#>>'{}')::integer;
    end if;
    if choisi=corr then note:=note+valeur; end if;
    detail:=detail||jsonb_build_array(jsonb_build_object(
      'question',q->'question','choix',choix,'correct',corr,'choisi',choisi,
      'ecrite',jsonb_typeof(q->'variantes')='array','reponse_saisie',case when jsonb_typeof(q->'variantes')='array' then rep end,
      'explication',q->'explication','notion',q->'notion','exercice',q->'exercice','points',valeur
    ));
  end loop;
  bareme := case when exists(select 1 from public.parcours_lecons p where p.quiz_id=s.quiz_id) then 20 else 10 end;
  insert into public.quiz_attempts (student_id,quiz_id,quiz_title,subject_id,score,total,detail,created_at,duree_secondes,quiz_chrono_session_id)
  values(s.student_id,s.quiz_id,s.quiz_title,s.subject_id,round(bareme*note/maximum,2),bareme,detail,
    least(clock_timestamp(),s.echeance), greatest(0,floor(extract(epoch from (least(clock_timestamp(),s.echeance)-s.debut))))::integer,s.id)
  returning id into a;
  update public.quiz_chrono_sessions set attempt_id=a, questions='[]'::jsonb, reponses='{}'::jsonb where id=s.id;
  return a;
end;
$$;

commit;
