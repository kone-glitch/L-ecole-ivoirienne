begin;

-- La fiche publique ne garde qu'un résumé. Les trois textes complets sont privés.
-- Aucun cours existant n'est converti ou activé par cette migration.
create table public.parcours_lecons (
  ressource_id uuid primary key references public.resources(id) on delete restrict,
  quiz_id uuid not null unique references public.quiz(id) on delete restrict,
  publication_effective timestamptz,
  seance_1 text not null check(length(seance_1) between 30 and 50000),
  seance_2 text not null check(length(seance_2) between 30 and 50000),
  seance_3 text not null check(length(seance_3) between 30 and 50000)
);
create table public.parcours_lecons_progression (
  ressource_id uuid not null references public.parcours_lecons(ressource_id) on delete restrict,
  eleve_id uuid not null references public.profiles(id) on delete cascade,
  ouverture_1 timestamptz,
  ouverture_2 timestamptz,
  ouverture_3 timestamptz,
  fin_3 timestamptz,
  primary key (ressource_id,eleve_id)
);
create table public.parcours_lecons_devoirs (
  ressource_id uuid primary key references public.parcours_lecons(ressource_id) on delete restrict,
  questions jsonb not null check(jsonb_typeof(questions)='array' and jsonb_array_length(questions) between 1 and 50),
  corrige_integral text check(corrige_integral is null or length(corrige_integral)<=50000)
);
create table public.parcours_lecons_devoirs_rendus (
  ressource_id uuid not null references public.parcours_lecons_devoirs(ressource_id) on delete restrict,
  eleve_id uuid not null references public.profiles(id) on delete cascade,
  rendu_le timestamptz not null default clock_timestamp(),
  note numeric not null check(note between 0 and 20),
  details jsonb not null,
  primary key(ressource_id,eleve_id)
);
alter table public.parcours_lecons_devoirs enable row level security;
alter table public.parcours_lecons_devoirs_rendus enable row level security;
revoke all on public.parcours_lecons_devoirs,public.parcours_lecons_devoirs_rendus from public,anon,authenticated,service_role;
alter table public.parcours_lecons enable row level security;
alter table public.parcours_lecons_progression enable row level security;
revoke all on public.parcours_lecons,public.parcours_lecons_progression from public,anon,authenticated;
grant select on public.parcours_lecons to service_role;

create function public.parcours_lecon_agir(p_eleve uuid,p_ressource uuid,p_action text,p_seance integer default null,p_reponses jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  r public.resources;
  z public.parcours_lecons;
  p public.parcours_lecons_progression;
  q public.quiz;
  instant timestamptz;
  texte text := null;
  nb integer;
  questions_devoir jsonb;
  corrige_devoir text;
  devoir jsonb := null;
  note_resultat numeric;
  detail jsonb := '[]';
  note_quiz numeric;
  dq jsonb;
  item record;
  points numeric := 0;
  maximum numeric := 0;
begin
  select * into z from public.parcours_lecons where ressource_id=p_ressource;
  if not found then return jsonb_build_object('statut','non_configure'); end if;
  instant := clock_timestamp();
  if p_action not in ('lire','ouvrir','finir','rendre') then return jsonb_build_object('statut','indisponible'); end if;

  select rr.* into r from public.resources rr
    join public.profiles e on e.id=p_eleve and e.role::text='student' and e.level_id=rr.level_id
    join public.level_subjects ls on (rr.level_id,rr.subject_id)=(ls.level_id,ls.subject_id)
    join public.levels l on l.id=rr.level_id
    join public.subjects s on s.id=rr.subject_id
  where rr.id=p_ressource and rr.published and rr.type::text='cours'
    and z.publication_effective is not null and z.publication_effective<=instant
    and (rr.publier_le is null or rr.publier_le<=instant)
    and not ((l.code='TLE_A' and s.slug='espagnol') or (l.code in ('TLE_A2','TLE_D') and s.slug='allemand'))
    and (public.examen_autorise(p_eleve,rr.subject_id,rr.access_tier)
      or (rr.access_tier::text<>'premium' and exists(select 1 from public.bibliotheque_decouverte_pour(p_eleve,rr.id))));
  if not found then return jsonb_build_object('statut','indisponible'); end if;
  select * into q from public.quiz where id=z.quiz_id and published and chrono_secondes=600 and not giga
    and duree_minutes is null and (level_id,subject_id,lecon_no)=(r.level_id,r.subject_id,r.lecon_no)
    and (case when r.access_tier::text='premium' then offre::text='premium' else offre::text<>'premium' end);
  if not found then return jsonb_build_object('statut','indisponible'); end if;
  select count(*) into nb from public.quiz_questions where quiz_id=q.id and published;
  if nb<>10 then return jsonb_build_object('statut','indisponible'); end if;

  if p_action<>'lire' then
    insert into public.parcours_lecons_progression (ressource_id,eleve_id) values (p_ressource,p_eleve) on conflict do nothing;
  end if;
  select * into p from public.parcours_lecons_progression where ressource_id=p_ressource and eleve_id=p_eleve for update;
  instant := clock_timestamp();
  if p_action='ouvrir' then
    if p_seance=1 then
      p.ouverture_1:=coalesce(p.ouverture_1,instant); texte:=z.seance_1;
    elsif p_seance=2 and p.ouverture_1+interval '20 minutes'<=instant then
      p.ouverture_2:=coalesce(p.ouverture_2,instant); texte:=z.seance_2;
    elsif p_seance=3 and p.ouverture_2+interval '20 minutes'<=instant then
      p.ouverture_3:=coalesce(p.ouverture_3,instant); texte:=z.seance_3;
    end if;
    if texte is null then return jsonb_build_object('statut','bloque'); end if;
  elsif p_action='finir' then
    if p.ouverture_3 is null then return jsonb_build_object('statut','bloque'); end if;
    p.fin_3:=coalesce(p.fin_3,instant);
  end if;
  if p_action<>'lire' then
    update public.parcours_lecons_progression
      set ouverture_1=p.ouverture_1,ouverture_2=p.ouverture_2,ouverture_3=p.ouverture_3,fin_3=p.fin_3
      where ressource_id=p_ressource and eleve_id=p_eleve;
  end if;
  if r.access_tier::text='premium' and public.current_tier(p_eleve)::text='premium'
    and z.publication_effective+interval '48 hours'<=instant then
    select questions,corrige_integral into questions_devoir,corrige_devoir from public.parcours_lecons_devoirs where ressource_id=p_ressource;
  end if;
  if p_action='rendre' and questions_devoir is null then return jsonb_build_object('statut','bloque'); end if;
  if questions_devoir is not null then
    select note,details into note_resultat,detail from public.parcours_lecons_devoirs_rendus where ressource_id=p_ressource and eleve_id=p_eleve;
    if p_action='rendre' and note_resultat is null then
      if p_reponses is null or jsonb_typeof(p_reponses)<>'object' then return jsonb_build_object('statut','bloque'); end if;
      detail:='[]'::jsonb;
      for item in select value,ordinality from jsonb_array_elements(questions_devoir) with ordinality loop
        dq:=item.value;
        if jsonb_typeof(dq->'choices') is distinct from 'array' or jsonb_typeof(dq->'bonne') is distinct from 'number'
          or jsonb_typeof(dq->'points') is distinct from 'number' then raise exception 'Barème de devoir invalide'; end if;
        if (dq->>'bonne')::numeric<>trunc((dq->>'bonne')::numeric) or (dq->>'bonne')::integer not between 0 and jsonb_array_length(dq->'choices')-1
          or (dq->>'points')::numeric<=0 or jsonb_array_length(dq->'choices') not between 2 and 6 then raise exception 'Barème de devoir invalide'; end if;
        maximum:=maximum+(dq->>'points')::numeric;
        if p_reponses->('q'||item.ordinality)=dq->'bonne' then points:=points+(dq->>'points')::numeric; end if;
        detail:=detail||jsonb_build_array(jsonb_build_object('id','q'||item.ordinality,'bonne',dq->'bonne','corrige',dq->>'corrige'));
      end loop;
      insert into public.parcours_lecons_devoirs_rendus(ressource_id,eleve_id,note,details)
      values(p_ressource,p_eleve,round(20*points/maximum,2),detail)
      returning note into note_resultat;
    end if;
    select jsonb_build_object('questions',jsonb_agg(jsonb_build_object('id','q'||ordinality,'question',value->>'question','choices',value->'choices') order by ordinality),
      'resultat',case when note_resultat is not null then jsonb_build_object('note',note_resultat,'details',detail,'corrige',corrige_devoir) end)
      into devoir from jsonb_array_elements(questions_devoir) with ordinality;
  end if;
  select round(20*score/nullif(total,0),2) into note_quiz from public.quiz_attempts
    where student_id=p_eleve and quiz_id=q.id order by created_at desc,id desc limit 1;
  return jsonb_build_object('statut','ok','serveur',instant,'texte',texte,
    'devoir',devoir,'note_quiz',note_quiz,
    'ouvertures',jsonb_build_array(p.ouverture_1,p.ouverture_2,p.ouverture_3),
    'fin',p.fin_3,'publication',z.publication_effective,
    'quiz',case when p.fin_3 is not null then q.id end);
end $$;
revoke all on function public.parcours_lecon_agir(uuid,uuid,text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.parcours_lecon_agir(uuid,uuid,text,integer,jsonb) to service_role;

-- Le lien direct et l'action débuter réutilisent la même garde côté serveur.
-- Ne pas octroyer l'accès à l'ancienne fonction via le REPL / PostgREST.
alter function public.quiz_chrono(uuid,uuid,text,uuid,jsonb) rename to quiz_chrono_sans_parcours;
revoke all on function public.quiz_chrono_sans_parcours(uuid,uuid,text,uuid,jsonb) from public,anon,authenticated,service_role;
create function public.quiz_chrono(p_student uuid,p_quiz uuid,p_action text,p_question uuid default null,p_reponse jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare res uuid; garde jsonb;
begin
  select ressource_id into res from public.parcours_lecons where quiz_id=p_quiz;
  if found then
    garde:=public.parcours_lecon_agir(p_student,res,'lire',null);
    if garde->>'statut' is distinct from 'ok' or garde->>'quiz' is distinct from p_quiz::text then
      return jsonb_build_object('statut','indisponible');
    end if;
  end if;
  return public.quiz_chrono_sans_parcours(p_student,p_quiz,p_action,p_question,p_reponse);
end $$;
revoke all on function public.quiz_chrono(uuid,uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.quiz_chrono(uuid,uuid,text,uuid,jsonb) to service_role;
commit;
