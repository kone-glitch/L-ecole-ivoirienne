-- Quiz par classe et matière, réservés à Standard et Premium.
-- Les bonnes réponses ne sont jamais lisibles depuis un navigateur : le serveur sert les questions
-- et la base corrige. Aucune donnée existante n'est modifiée (les tables de quiz sont vides).
begin;

create table public.quiz (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 3 and 120),
  level_id integer not null references public.levels(id),
  subject_id integer not null references public.subjects(id),
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index quiz_level_idx on public.quiz (level_id) where published;
alter table public.quiz enable row level security;
revoke all on table public.quiz from public, anon, authenticated;
grant select, insert, update, delete on table public.quiz to service_role;

alter table public.quiz_questions
  add column quiz_id uuid references public.quiz(id) on delete cascade,
  add column position integer not null default 0,
  add column notion text check (char_length(notion) <= 120),
  alter column chapter_id drop not null,
  add constraint quiz_questions_rattachement check (quiz_id is not null or chapter_id is not null);
create index quiz_questions_quiz_idx on public.quiz_questions (quiz_id, position);
-- correct_index était lisible par tout élève abonné en appelant la base directement.
revoke all on table public.quiz_questions from public, anon, authenticated;
grant select, insert, update, delete on table public.quiz_questions to service_role;

-- Le résultat garde une copie des questions : modifier ou supprimer un quiz ne change pas les notes passées.
alter table public.quiz_attempts
  alter column chapter_id drop not null,
  add column quiz_id uuid references public.quiz(id) on delete set null,
  add column quiz_title text,
  add column subject_id integer references public.subjects(id),
  add column detail jsonb;
create index quiz_attempts_eleve_idx on public.quiz_attempts (student_id, created_at desc);
-- Lecture limitée par la règle existante : l'élève et son parent.
grant select on table public.quiz_attempts to authenticated, service_role;

-- Enregistrement d'un quiz et de toutes ses questions, en une seule fois.
create function public.quiz_enregistrer(p_id uuid, p_title text, p_level integer, p_subject integer, p_questions jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if jsonb_typeof(p_questions) is distinct from 'array' or jsonb_array_length(p_questions) not between 1 and 50 then
    raise exception 'Nombre de questions invalide.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_questions) q
    where jsonb_typeof(q->'choix') is distinct from 'array'
      or jsonb_array_length(q->'choix') not between 2 and 6
      or (q->>'correct')::int not between 0 and jsonb_array_length(q->'choix') - 1
      or (q->>'correct') is null
      or char_length(trim(coalesce(q->>'question', ''))) = 0) then
    raise exception 'Question invalide.';
  end if;

  if p_id is null then
    insert into public.quiz (title, level_id, subject_id) values (trim(p_title), p_level, p_subject) returning id into v_id;
  else
    update public.quiz set title = trim(p_title), level_id = p_level, subject_id = p_subject, updated_at = now()
      where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Quiz introuvable.'; end if;
    delete from public.quiz_questions where quiz_id = v_id;
  end if;

  insert into public.quiz_questions (quiz_id, position, question, choices, correct_index, explanation, notion, published)
  select v_id, rang::int, q->>'question', q->'choix', (q->>'correct')::int, nullif(q->>'explication', ''), nullif(q->>'notion', ''), true
  from jsonb_array_elements(p_questions) with ordinality as t(q, rang);
  return v_id;
end;
$$;

-- Correction. p_reponses : { "id de la question": numéro du choix }. Une question sans réponse est fausse.
create function public.quiz_corriger(p_student uuid, p_quiz uuid, p_reponses jsonb)
returns table (status text, attempt_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_level integer;
  v_tier public.access_tier;
  v_quiz public.quiz;
  v_limite integer;
  v_id uuid;
  v_detail jsonb;
  v_score integer;
  v_total integer;
begin
  -- Verrou sur l'élève : deux envois simultanés passent l'un après l'autre.
  select p.level_id into v_level from public.profiles p where p.id = p_student and p.role::text = 'student' for update;
  if not found then return query select 'introuvable', null::uuid; return; end if;
  v_tier := public.current_tier(p_student);
  if v_tier is null or v_tier = 'gratuit' then return query select 'abonnement', null::uuid; return; end if;
  select * into v_quiz from public.quiz z where z.id = p_quiz and z.published and z.level_id = v_level;
  if not found then return query select 'introuvable', null::uuid; return; end if;

  -- Double clic : le premier résultat est rendu, sans nouvelle tentative.
  select a.id into v_id from public.quiz_attempts a
    where a.student_id = p_student and a.quiz_id = p_quiz and a.created_at > clock_timestamp() - interval '5 seconds'
    order by a.created_at desc limit 1;
  if found then return query select 'ok', v_id; return; end if;

  -- Limite de l'offre, réglée dans l'administration. Vide = sans limite, avec un garde-fou technique.
  select coalesce(l.quizzes_per_day, 200) into v_limite from public.tier_limits l where l.tier = v_tier;
  if (select count(*) from public.quiz_attempts a where a.student_id = p_student
      and a.created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC') >= coalesce(v_limite, 0) then
    return query select 'limite', null::uuid; return;
  end if;

  select jsonb_agg(jsonb_build_object('question', x.question, 'choix', x.choices, 'correct', x.correct_index,
      'choisi', x.choisi, 'explication', x.explanation, 'notion', x.notion) order by x.position, x.id),
    count(*) filter (where x.choisi = x.correct_index), count(*)
  into v_detail, v_score, v_total
  from (
    select q.*, case when p_reponses->>(q.id::text) ~ '^[0-5]$' then (p_reponses->>(q.id::text))::int end as choisi
    from public.quiz_questions q where q.quiz_id = p_quiz
  ) x;
  if v_total = 0 then return query select 'introuvable', null::uuid; return; end if;
  if not jsonb_path_exists(v_detail, '$[*].choisi ? (@ != null)') then return query select 'vide', null::uuid; return; end if;

  insert into public.quiz_attempts (student_id, quiz_id, quiz_title, subject_id, score, total, detail, created_at)
  values (p_student, p_quiz, v_quiz.title, v_quiz.subject_id, v_score, v_total, v_detail, clock_timestamp())
  returning id into v_id;
  return query select 'ok', v_id;
end;
$$;

revoke all on function public.quiz_enregistrer(uuid, text, integer, integer, jsonb) from public, anon, authenticated;
revoke all on function public.quiz_corriger(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.quiz_enregistrer(uuid, text, integer, integer, jsonb) to service_role;
grant execute on function public.quiz_corriger(uuid, uuid, jsonb) to service_role;

commit;
