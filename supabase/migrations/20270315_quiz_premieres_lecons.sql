begin;
alter table public.quiz add column chrono_secondes integer,
  add constraint quiz_chrono_ordinaire check (chrono_secondes is null or (
    chrono_secondes between 60 and 7200 and duree_minutes is null and not giga
    and (ouvre_le is null or ferme_le is null or ouvre_le < ferme_le)));
alter table public.quiz_questions add column variantes_ecrites jsonb;

create table public.quiz_chrono_sessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  quiz_id uuid not null references public.quiz(id) on delete restrict,
  quiz_title text not null,
  subject_id integer not null references public.subjects(id),
  debut timestamptz not null,
  echeance timestamptz not null,
  questions jsonb not null,
  reponses jsonb not null default '{}'::jsonb,
  attempt_id uuid references public.quiz_attempts(id) on delete cascade,
  unique (student_id,quiz_id)
);
create index quiz_chrono_echeances on public.quiz_chrono_sessions (echeance) where attempt_id is null;
alter table public.quiz_chrono_sessions enable row level security;
revoke all on public.quiz_chrono_sessions from public, anon, authenticated, service_role;

-- The former correction endpoint must never grade a timed quiz, even on an old open page.
alter table public.quiz_attempts add column quiz_chrono_session_id uuid;
create unique index quiz_chrono_une_note on public.quiz_attempts (quiz_chrono_session_id)
  where quiz_chrono_session_id is not null;
create function public.quiz_chrono_verifier_essai() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.quiz_chrono_session_id is null and exists (
    select 1 from public.quiz q where q.id=new.quiz_id and q.chrono_secondes is not null
  ) then raise exception 'Utilisez la session chronométrée.'; end if;
  return new;
end;
$$;
revoke all on function public.quiz_chrono_verifier_essai() from public,anon,authenticated,service_role;
create trigger quiz_chrono_verifier_essai before insert on public.quiz_attempts
  for each row execute function public.quiz_chrono_verifier_essai();

create function public.quiz_chrono_normaliser(texte text) returns text language sql immutable set search_path='' as $$
  select lower(trim(regexp_replace(normalize(texte, NFC),'[[:space:]]+',' ','g')))
$$;

-- An immutable private snapshot permits deterministic grading even if the subject is edited later.
create function public.quiz_chrono_noter(p_session uuid) returns uuid language plpgsql security definer set search_path='' as $$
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
  insert into public.quiz_attempts (student_id,quiz_id,quiz_title,subject_id,score,total,detail,created_at,duree_secondes,quiz_chrono_session_id)
  values(s.student_id,s.quiz_id,s.quiz_title,s.subject_id,round(10*note/maximum,2),10,detail,
    least(clock_timestamp(),s.echeance), greatest(0,floor(extract(epoch from (least(clock_timestamp(),s.echeance)-s.debut))))::integer,s.id)
  returning id into a;
  update public.quiz_chrono_sessions set attempt_id=a, questions='[]'::jsonb, reponses='{}'::jsonb where id=s.id;
  return a;
end;
$$;


create function public.quiz_chrono_autorise(p_student uuid,p_quiz uuid) returns boolean
language sql stable security definer set search_path=''
as $$
  select exists (
    select 1 from public.quiz q
    join public.profiles p on p.id=p_student and p.role::text='student' and p.level_id=q.level_id
    where q.id=p_quiz and q.published and q.chrono_secondes is not null
      and q.duree_minutes is null and not q.giga
      and exists(select 1 from public.quiz_questions qq where qq.quiz_id=q.id and qq.published)
      and (
        (public.examen_autorise(p_student,q.subject_id,q.offre) and exists(
          select 1 from public.resources r
          join public.level_subjects ls on (ls.level_id,ls.subject_id)=(r.level_id,r.subject_id)
          where (r.level_id,r.subject_id,r.lecon_no)=(q.level_id,q.subject_id,q.lecon_no)
            and r.type::text='cours' and r.published and r.publier_le is null
            and public.examen_autorise(p_student,r.subject_id,r.access_tier)
            and nullif(regexp_replace(r.body,'[[:space:]]','','g'),'') is not null))
        or (q.offre='gratuit'::public.access_tier and q.lecon_no is not null and exists (
          select 1 from public.bibliotheque_decouverte_pour(p_student,null) d
          join public.resources r on r.id=d.id
          where (r.level_id,r.subject_id,r.lecon_no)=(q.level_id,q.subject_id,q.lecon_no)
        ))
      )
  )
$$;
revoke all on function public.quiz_chrono_autorise(uuid,uuid) from public,anon,authenticated,service_role;

create function public.quiz_chrono_de_cours(p_ressource uuid) returns uuid
language sql stable security definer set search_path=''
as $$
  select q.id from public.resources r
  join public.quiz q on (q.level_id,q.subject_id,q.lecon_no)=(r.level_id,r.subject_id,r.lecon_no)
  join public.profiles p on p.id=auth.uid() and p.role::text='student' and p.level_id=r.level_id
  join public.level_subjects ls on (ls.level_id,ls.subject_id)=(q.level_id,q.subject_id)
  join public.levels l on l.id=q.level_id
  join public.subjects m on m.id=q.subject_id
  where r.id=p_ressource and r.type::text='cours' and r.published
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
  limit 1
$$;
revoke all on function public.quiz_chrono_de_cours(uuid) from public,anon;
grant execute on function public.quiz_chrono_de_cours(uuid) to authenticated;

-- List only what this learner could actually launch from their discovery course.
-- The same chooser handles the lesson button and the Free quiz list.
create function public.quiz_chrono_disponibles()
returns table (quiz_id uuid, titre text, matiere text, titre_lecon text)
language sql stable security definer set search_path=''
as $$
  select distinct q.id,q.title::text,d.matiere,d.titre
  from public.bibliotheque_decouverte_pour(auth.uid(),null) d
  join public.quiz q on q.id=public.quiz_chrono_de_cours(d.id)
  order by d.matiere,d.titre,q.id
$$;
revoke all on function public.quiz_chrono_disponibles() from public,anon;
grant execute on function public.quiz_chrono_disponibles() to authenticated;


create function public.quiz_chrono(p_student uuid, p_quiz uuid, p_action text, p_question uuid default null, p_reponse jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.quiz_chrono_sessions; z public.quiz; q jsonb; qset jsonb; n timestamptz; e timestamptz;
  classe integer; offre public.access_tier; limite integer; jour timestamptz; a uuid;
begin
  if p_action not in ('lire','commencer','sauver','terminer') then return jsonb_build_object('statut','indisponible'); end if;
  -- Serializes starts and the old daily-limit calculation on the same pupil.
  if p_action='commencer' then
    select level_id into classe from public.profiles where id=p_student and role::text='student' for no key update;
  else
    select level_id into classe from public.profiles where id=p_student and role::text='student';
  end if;
  if not found then return jsonb_build_object('statut','indisponible'); end if;
  select * into s from public.quiz_chrono_sessions where student_id=p_student and quiz_id=p_quiz for update;
  if found then
    if s.attempt_id is not null then return jsonb_build_object('statut','termine','resultat',s.attempt_id); end if;
    n:=clock_timestamp();
    if n>=s.echeance then
      a:=public.quiz_chrono_noter(s.id);
      return jsonb_build_object('statut','termine','resultat',a);
    end if;
  else
    select * into z from public.quiz where id=p_quiz and published and level_id=classe
      and chrono_secondes is not null and duree_minutes is null and not giga for share;
    if not found or not public.quiz_chrono_autorise(p_student,z.id) then return jsonb_build_object('statut','indisponible'); end if;
    n:=clock_timestamp();
    if z.ouvre_le>n or z.ferme_le<=n then return jsonb_build_object('statut','ferme'); end if;
    if p_action='lire' then return jsonb_build_object('statut','pret','duree',z.chrono_secondes,'ferme',z.ferme_le); end if;
    if p_action<>'commencer' then return jsonb_build_object('statut','indisponible'); end if;
    offre:=public.current_tier(p_student);
    if coalesce(offre::text,'gratuit')='gratuit' then offre:='standard'; end if;
    select coalesce(quizzes_per_day,200) into limite from public.tier_limits where tier=offre;
    jour:=date_trunc('day',n at time zone 'UTC') at time zone 'UTC';
    if (select count(*) from public.quiz_attempts where student_id=p_student and not examen
      and quiz_chrono_session_id is null and created_at>=jour)
      +(select count(*) from public.quiz_chrono_sessions where student_id=p_student and debut>=jour) >= coalesce(limite,0)
    then return jsonb_build_object('statut','limite'); end if;
    select jsonb_agg(jsonb_build_object('id',qz.id,'question',qz.question,'choices',qz.choices,'correct',qz.correct_index,
      'explication',qz.explanation,'notion',qz.notion,'exercice',qz.exercice,'points',qz.points,
      'variantes',qz.variantes_ecrites) order by qz.position,qz.id)
      into qset from public.quiz_questions qz where qz.quiz_id=z.id and qz.published;
    if qset is null then return jsonb_build_object('statut','indisponible'); end if;
    n:=clock_timestamp();
    if z.ferme_le<=n then return jsonb_build_object('statut','ferme'); end if;
    e:=least(n+make_interval(secs=>z.chrono_secondes),z.ferme_le);
    insert into public.quiz_chrono_sessions(student_id,quiz_id,quiz_title,subject_id,debut,echeance,questions)
      values(p_student,p_quiz,z.title,z.subject_id,n,e,qset) returning * into s;
  end if;
  -- New answers are accepted only with the current class, entitlement, and published quiz.
  if not exists (select 1 from public.quiz qz where qz.id=p_quiz and qz.published and qz.level_id=classe
      and public.quiz_chrono_autorise(p_student,qz.id))
  then return jsonb_build_object('statut','indisponible'); end if;
  if p_action='sauver' then
    select value into q from jsonb_array_elements(s.questions) where value->>'id'=p_question::text;
    if not found then return jsonb_build_object('statut','invalide'); end if;
    if p_reponse is null or p_reponse='null'::jsonb then s.reponses:=s.reponses-p_question::text;
    else
      if jsonb_typeof(q->'variantes')='array' then
        if jsonb_typeof(p_reponse)<>'string' or length(p_reponse#>>'{}')>300 then return jsonb_build_object('statut','invalide'); end if;
        if length(public.quiz_chrono_normaliser(p_reponse#>>'{}'))=0 then s.reponses:=s.reponses-p_question::text;
        else s.reponses:=jsonb_set(s.reponses,array[p_question::text],p_reponse); end if;
      else
        if jsonb_typeof(p_reponse)<>'number' or (p_reponse#>>'{}')!~'^[0-5]$'
          or (p_reponse#>>'{}')::integer>=jsonb_array_length(q->'choices') then return jsonb_build_object('statut','invalide'); end if;
        s.reponses:=jsonb_set(s.reponses,array[p_question::text],p_reponse);
      end if;
    end if;
    if clock_timestamp()>=s.echeance then
      a:=public.quiz_chrono_noter(s.id);return jsonb_build_object('statut','termine','resultat',a);
    end if;
    update public.quiz_chrono_sessions set reponses=s.reponses where id=s.id;
    return jsonb_build_object('statut','sauve');
  end if;
  if p_action='terminer' then
    a:=public.quiz_chrono_noter(s.id);return jsonb_build_object('statut','termine','resultat',a);
  end if;
  return jsonb_build_object('statut','cours','echeance',s.echeance,'serveur',clock_timestamp(),'reponses',s.reponses,'questions',
    (select jsonb_agg(jsonb_build_object('id',value->'id','question',value->'question','exercice',value->'exercice',
      'ecrite',coalesce(jsonb_typeof(value->'variantes')='array',false),
      'choices',case when jsonb_typeof(value->'variantes')='array' then '[]'::jsonb else value->'choices' end) order by position)
      from jsonb_array_elements(s.questions) with ordinality as t(value,position)));
end;
$$;

create function public.quiz_chrono_cloturer() returns integer language plpgsql security definer set search_path='' as $$
declare s record; n integer:=0;
begin
  for s in select id from public.quiz_chrono_sessions where attempt_id is null and echeance<=clock_timestamp()
    order by echeance limit 250 for update skip locked
  loop perform public.quiz_chrono_noter(s.id); n:=n+1; end loop;
  return n;
end;
$$;
revoke all on function public.quiz_chrono_normaliser(text),public.quiz_chrono_noter(uuid),public.quiz_chrono_cloturer()
  from public,anon,authenticated,service_role;
revoke all on function public.quiz_chrono(uuid,uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.quiz_chrono(uuid,uuid,text,uuid,jsonb) to service_role;
do $$
begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    perform cron.schedule('quiz-chronos-cloture','* * * * *','select public.quiz_chrono_cloturer()');
  end if;
end;
$$;


commit;
