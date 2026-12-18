-- Migration additive : aucun sujet n'est publié, aucun droit ni délai n'est modifié.
alter table public.quiz add column devoir boolean not null default false,
  add constraint quiz_devoir_sans_chronometre check (not devoir or (duree_minutes is null and not giga));

alter table public.quiz_attempts add column categorie_note text;
update public.quiz_attempts a set categorie_note = case
  when not a.examen then 'quiz'
  when q.giga then 'grand_examen'
  when q.duree_minutes is not null then 'examen_blanc'
  else 'examen_non_classe' end
from public.quiz q where q.id = a.quiz_id;
update public.quiz_attempts set categorie_note = case when examen then 'examen_non_classe' else 'quiz' end
where categorie_note is null;
alter table public.quiz_attempts alter column categorie_note set not null,
  add constraint quiz_attempts_categorie_note check
    (categorie_note in ('quiz','devoir','examen_blanc','grand_examen','examen_non_classe'));

-- Fige la catégorie lors de la correction, y compris les notes saisies via le Giga examen.
create function public.quiz_figer_categorie_note() returns trigger language plpgsql
  security definer set search_path = '' as $$
declare z public.quiz;
begin
  select * into z from public.quiz where id = new.quiz_id;
  new.categorie_note := case when new.examen then
    case when z.giga then 'grand_examen' when z.duree_minutes is not null then 'examen_blanc'
      else 'examen_non_classe' end
    when z.devoir then 'devoir' else 'quiz' end;
  return new;
end;
$$;
revoke all on function public.quiz_figer_categorie_note() from public, anon, authenticated;
create trigger quiz_figer_categorie_note before insert on public.quiz_attempts
for each row execute function public.quiz_figer_categorie_note();

-- Réutilise les validations actuelles ; l'enregistrement du devoir et de sa leçon est atomique.
create function public.quiz_enregistrer_avec_devoir(
  p_id uuid, p_title text, p_level integer, p_subject integer, p_questions jsonb,
  p_duree integer, p_giga boolean, p_sujet text, p_offre public.access_tier,
  p_devoir boolean, p_lecon text, p_lecon_no integer
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid; ancien public.quiz;
begin
  if p_devoir and (p_duree is not null or p_giga) then raise exception 'Type incompatible.'; end if;
  if p_id is not null then
    select * into ancien from public.quiz where id = p_id for update;
    if not found then raise exception 'Quiz introuvable.'; end if;
    if (ancien.devoir or p_devoir) and (ancien.devoir is distinct from p_devoir)
      and (ancien.published or ancien.duree_minutes is not null or p_duree is not null
           or exists (select 1 from public.quiz_attempts a where a.quiz_id = p_id)) then
      raise exception 'Type verrouillé.';
    end if;
  end if;
  v_id := public.quiz_enregistrer(p_id,p_title,p_level,p_subject,p_questions,p_duree,p_giga,p_sujet,p_offre);
  update public.quiz set devoir = p_devoir, lecon = case when p_duree is null then p_lecon end,
    lecon_no = case when p_duree is null then p_lecon_no end where id = v_id;
  return v_id;
end;
$$;
revoke all on function public.quiz_enregistrer_avec_devoir(uuid,text,integer,integer,jsonb,integer,boolean,text,public.access_tier,boolean,text,integer) from public, anon, authenticated;
grant execute on function public.quiz_enregistrer_avec_devoir(uuid,text,integer,integer,jsonb,integer,boolean,text,public.access_tier,boolean,text,integer) to service_role;

-- Les devoirs utilisent le barème des questions ; les quiz conservent un point par question.
create or replace function public.quiz_corriger(p_student uuid, p_quiz uuid, p_reponses jsonb)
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
  v_score numeric;
  v_total numeric;
begin
  -- Verrou sur l'élève : deux envois simultanés passent l'un après l'autre.
  select p.level_id into v_level from public.profiles p where p.id = p_student and p.role::text = 'student' for update;
  if not found then return query select 'introuvable', null::uuid; return; end if;
  v_tier := public.current_tier(p_student);
  select * into v_quiz from public.quiz z where z.id = p_quiz and z.published and z.level_id = v_level
    and z.duree_minutes is null;
  if not found then return query select 'introuvable', null::uuid; return; end if;
  if not public.examen_autorise(p_student, v_quiz.subject_id, v_quiz.offre) then
    return query select 'abonnement', null::uuid; return;
  end if;
  -- Inscrit à une seule matière : même limite par jour que l'offre Standard.
  if coalesce(v_tier::text, 'gratuit') = 'gratuit' then v_tier := 'standard'; end if;

  -- Double clic : le premier résultat est rendu, sans nouvelle tentative.
  select a.id into v_id from public.quiz_attempts a
    where a.student_id = p_student and a.quiz_id = p_quiz and a.created_at > clock_timestamp() - interval '5 seconds'
    order by a.created_at desc limit 1;
  if found then return query select 'ok', v_id; return; end if;

  -- Limite de l'offre, réglée dans l'administration. Vide = sans limite, avec un garde-fou technique.
  select coalesce(l.quizzes_per_day, 200) into v_limite from public.tier_limits l where l.tier = v_tier;
  if (select count(*) from public.quiz_attempts a where a.student_id = p_student and not a.examen
      and a.created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC') >= coalesce(v_limite, 0) then
    return query select 'limite', null::uuid; return;
  end if;

  select jsonb_agg(jsonb_build_object('question', x.question, 'choix', x.choices, 'correct', x.correct_index,
      'choisi', x.choisi, 'explication', x.explanation, 'notion', x.notion,
      'points', case when v_quiz.devoir then x.points else 1 end,
      'exercice', x.exercice) order by x.position, x.id),
    coalesce(sum(case when v_quiz.devoir then x.points else 1 end) filter (where x.choisi = x.correct_index), 0),
    coalesce(sum(case when v_quiz.devoir then x.points else 1 end), 0)
  into v_detail, v_score, v_total
  from (
    select q.*, case when p_reponses->>(q.id::text) ~ '^[0-5]$' then (p_reponses->>(q.id::text))::int end as choisi
    from public.quiz_questions q where q.quiz_id = p_quiz and q.published
  ) x;
  if v_total = 0 then return query select 'introuvable', null::uuid; return; end if;
  if not jsonb_path_exists(v_detail, '$[*].choisi ? (@ != null)') then return query select 'vide', null::uuid; return; end if;

  insert into public.quiz_attempts (student_id, quiz_id, quiz_title, subject_id, score, total, detail, created_at)
  values (p_student, p_quiz, v_quiz.title, v_quiz.subject_id, v_score, v_total, v_detail, clock_timestamp())
  returning id into v_id;
  return query select 'ok', v_id;
end;
$$;
