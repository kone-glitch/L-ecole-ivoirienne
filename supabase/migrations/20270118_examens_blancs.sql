-- Examens blancs : un quiz avec une durée, fermé tant que l'administration ne l'a pas lancé.
-- Réservés à Standard et Premium. Une seule copie par élève et par lancement ; la note et la correction
-- ne sont lisibles qu'après la fermeture. Un abonné à une seule matière (LEI Spécial) passe les examens
-- de cette matière. « Giga examen » : le sujet est sur le site, la copie est déposée sur WhatsApp et
-- l'administration saisit les notes. « published » = déverrouillé.
-- L'heure de fin, la copie et la correction restent dans la base : le navigateur ne décide de rien.
-- Aucune donnée existante n'est modifiée ni supprimée.
begin;

alter table public.quiz
  add column duree_minutes integer check (duree_minutes between 5 and 720),
  add column giga boolean not null default false,
  -- Sujet Standard : toutes les offres payantes. Sujet Premium : Premium, et LEI Spécial pour sa matière.
  add column offre public.access_tier not null default 'standard' check (offre::text in ('standard', 'premium')),
  add column ouvre_le timestamptz,
  add column ferme_le timestamptz,
  add column communique text check (char_length(communique) <= 1500),
  add column lien_groupe text check (lien_groupe ~ '^https://(chat\.whatsapp\.com/[A-Za-z0-9_-]{10,60}|wa\.me/[0-9]{8,15})$'),
  add column sujet text check (char_length(sujet) <= 20000),
  add column classement_le timestamptz,
  add constraint quiz_giga_duree check (not giga or duree_minutes is not null),
  add constraint quiz_examen_lance check (
    not published or duree_minutes is null or (ouvre_le is not null and ferme_le > ouvre_le)),
  add constraint quiz_giga_lien check (not published or not giga or (lien_groupe is not null and sujet is not null));

-- Barème et énoncé commun à plusieurs questions (« Exercice 1 : ... »).
alter table public.quiz_questions
  add column points numeric(4, 2) not null default 1 check (points > 0 and points <= 20),
  add column exercice text check (char_length(exercice) <= 4000);

-- Les notes d'examen peuvent contenir des demi-points : les notes existantes gardent leur valeur.
alter table public.quiz_attempts
  alter column score type numeric(6, 2),
  alter column total type numeric(6, 2),
  add column examen boolean not null default false,
  add column duree_secondes integer,
  add column visible_le timestamptz;

-- S'ajoute à la règle existante (l'élève et son parent), sans la modifier :
-- la note et la correction d'un examen restent cachées jusqu'à sa fermeture.
create policy quiz_attempts_apres_fermeture on public.quiz_attempts
  as restrictive for select using (visible_le is null or visible_le <= now());

create table public.examen_sessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  quiz_id uuid references public.quiz(id) on delete set null,
  titre text not null,
  subject_id integer references public.subjects(id),
  -- Copie du sujet au départ, bonnes réponses comprises : modifier l'examen ne change pas une épreuve commencée.
  sujet jsonb not null,
  reponses jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default clock_timestamp(),
  ends_at timestamptz not null,
  visible_le timestamptz not null,
  attempt_id uuid references public.quiz_attempts(id) on delete set null,
  termine boolean not null default false
);
create unique index examen_sessions_ouverte_idx on public.examen_sessions (student_id, quiz_id) where not termine;
create index examen_sessions_eleve_idx on public.examen_sessions (student_id, quiz_id);
create index examen_sessions_suivi_idx on public.examen_sessions (quiz_id);
alter table public.examen_sessions enable row level security;
revoke all on table public.examen_sessions from public, anon, authenticated;
grant select, insert, update, delete on table public.examen_sessions to service_role;

-- Correction d'une copie. Fonction interne, appelée seulement par celles qui suivent.
create function public.examen_noter(p_session uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.examen_sessions;
  v_detail jsonb;
  v_score numeric;
  v_total numeric;
  v_fin timestamptz;
  v_id uuid;
begin
  select * into v_s from public.examen_sessions e where e.id = p_session for update;
  if not found or v_s.termine then return v_s.attempt_id; end if;
  v_fin := least(clock_timestamp(), v_s.ends_at);

  select jsonb_agg(jsonb_build_object('question', x.s->'question', 'choix', x.s->'choix', 'correct', x.s->'correct',
      'choisi', x.choisi, 'explication', x.s->'explication', 'notion', x.s->'notion',
      'points', x.s->'points', 'exercice', x.s->'exercice') order by x.rang),
    coalesce(sum((x.s->>'points')::numeric) filter (where x.choisi = (x.s->>'correct')::int), 0),
    sum((x.s->>'points')::numeric)
  into v_detail, v_score, v_total
  from (
    select t.s, t.rang,
      case when v_s.reponses->>(t.s->>'id') ~ '^[0-5]$' then (v_s.reponses->>(t.s->>'id'))::int end as choisi
    from jsonb_array_elements(v_s.sujet) with ordinality as t(s, rang)
  ) x;

  insert into public.quiz_attempts (student_id, quiz_id, quiz_title, subject_id, score, total, detail, created_at, examen, duree_secondes, visible_le)
  values (v_s.student_id, v_s.quiz_id, v_s.titre, v_s.subject_id, v_score, v_total, v_detail, v_fin, true,
    ceil(extract(epoch from v_fin - v_s.started_at))::int, v_s.visible_le)
  returning id into v_id;
  update public.examen_sessions set termine = true, attempt_id = v_id where id = p_session;
  return v_id;
end;
$$;

-- Corrige les copies dont le temps est écoulé, avec les dernières réponses enregistrées.
create function public.examen_cloturer(p_student uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  for v_id in select e.id from public.examen_sessions e
    where e.student_id = p_student and not e.termine and e.ends_at + interval '20 seconds' < clock_timestamp()
  loop
    perform public.examen_noter(v_id);
  end loop;
end;
$$;

-- Premium : tous les sujets. Standard : les sujets Standard. LEI Spécial : tous les sujets des matières payées.
create function public.examen_autorise(p_student uuid, p_subject integer, p_offre public.access_tier default 'standard')
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(case public.current_tier(p_student)::text when 'premium' then true when 'standard' then p_offre::text <> 'premium' end, false)
    or exists (select 1 from public.special_abonnements a
      where a.client_id = p_student and a.subject_id = p_subject and a.parcours = 'scolaire'
        and a.annule_le is null and now() >= a.debut and now() < a.fin);
$$;

-- Départ, seulement entre l'ouverture et la fermeture. Une épreuve déjà commencée est reprise,
-- sans remettre le chronomètre à zéro. Une copie rendue ne peut pas être refaite.
create function public.examen_commencer(p_student uuid, p_quiz uuid)
returns table (status text, session_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_level integer;
  v_quiz public.quiz;
  v_sujet jsonb;
  v_id uuid;
begin
  -- Verrou sur l'élève : deux départs simultanés passent l'un après l'autre.
  select p.level_id into v_level from public.profiles p where p.id = p_student and p.role::text = 'student' for update;
  if not found then return query select 'introuvable', null::uuid; return; end if;

  perform public.examen_cloturer(p_student);
  select e.id into v_id from public.examen_sessions e where e.student_id = p_student and e.quiz_id = p_quiz and not e.termine;
  if found then return query select 'ok', v_id; return; end if;

  select * into v_quiz from public.quiz z
    where z.id = p_quiz and z.published and z.level_id = v_level and z.duree_minutes is not null and not z.giga;
  if not found then return query select 'introuvable', null::uuid; return; end if;
  if not public.examen_autorise(p_student, v_quiz.subject_id, v_quiz.offre) then
    return query select 'abonnement', null::uuid; return;
  end if;

  if exists (select 1 from public.examen_sessions e
    where e.student_id = p_student and e.quiz_id = p_quiz and e.started_at >= v_quiz.ouvre_le) then
    return query select 'rendue', null::uuid; return;
  end if;
  if clock_timestamp() < v_quiz.ouvre_le or clock_timestamp() >= v_quiz.ferme_le then
    return query select 'ferme', null::uuid; return;
  end if;

  select jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'choix', q.choices, 'correct', q.correct_index,
      'explication', q.explanation, 'notion', q.notion, 'points', q.points, 'exercice', q.exercice) order by q.position, q.id)
    into v_sujet from public.quiz_questions q where q.quiz_id = p_quiz;
  if v_sujet is null then return query select 'introuvable', null::uuid; return; end if;

  insert into public.examen_sessions (student_id, quiz_id, titre, subject_id, sujet, started_at, ends_at, visible_le)
  values (p_student, p_quiz, v_quiz.title, v_quiz.subject_id, v_sujet, clock_timestamp(),
    least(clock_timestamp() + make_interval(mins => v_quiz.duree_minutes), v_quiz.ferme_le), v_quiz.ferme_le)
  returning id into v_id;
  return query select 'ok', v_id;
end;
$$;

-- Enregistre les réponses en cours d'épreuve. Refusé après la fin, avec 15 secondes de marge pour le réseau.
create function public.examen_sauver(p_student uuid, p_session uuid, p_reponses jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if jsonb_typeof(p_reponses) is distinct from 'object' or length(p_reponses::text) > 10000 then return false; end if;
  update public.examen_sessions e set reponses = p_reponses
    where e.id = p_session and e.student_id = p_student and not e.termine
      and clock_timestamp() <= e.ends_at + interval '15 seconds';
  return found;
end;
$$;

-- Copie rendue par l'élève.
create function public.examen_rendre(p_student uuid, p_session uuid, p_reponses jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.examen_sessions e where e.id = p_session and e.student_id = p_student for update;
  if not found then return null; end if;
  perform public.examen_sauver(p_student, p_session, p_reponses);
  return public.examen_noter(p_session);
end;
$$;

-- Lancement par l'administration : dates, communiqué et, pour un giga examen, lien du groupe.
-- Fermeture vide = ouverture + durée.
create function public.examen_lancer(
  p_id uuid, p_ouvre timestamptz, p_ferme timestamptz, p_communique text, p_lien text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quiz public.quiz;
  v_ouvre timestamptz := coalesce(p_ouvre, now());
  v_ferme timestamptz;
begin
  select * into v_quiz from public.quiz z where z.id = p_id and z.duree_minutes is not null for update;
  if not found then return 'introuvable'; end if;
  if v_quiz.published then return 'deja'; end if;
  v_ferme := coalesce(p_ferme, v_ouvre + make_interval(mins => v_quiz.duree_minutes));
  if v_ferme <= now() or v_ferme < v_ouvre + make_interval(mins => v_quiz.duree_minutes) then return 'dates'; end if;
  if v_quiz.giga and coalesce(p_lien, '') !~ '^https://(chat\.whatsapp\.com/[A-Za-z0-9_-]{10,60}|wa\.me/[0-9]{8,15})$' then return 'lien'; end if;
  -- Un vrai sujet, pas quelques questions : au moins 10. Un giga examen a un sujet écrit.
  if not v_quiz.giga and (select count(*) from public.quiz_questions q where q.quiz_id = p_id) < 10 then return 'court'; end if;
  update public.quiz set published = true, ouvre_le = v_ouvre, ferme_le = v_ferme, updated_at = now(),
    communique = nullif(trim(coalesce(p_communique, '')), ''),
    lien_groupe = case when v_quiz.giga then p_lien end, classement_le = null
  where id = p_id;
  -- Prolongation (même ouverture) : les copies déjà rendues restent cachées jusqu'à la nouvelle fermeture.
  update public.examen_sessions set visible_le = v_ferme where quiz_id = p_id and started_at >= v_ouvre;
  update public.quiz_attempts a set visible_le = v_ferme from public.examen_sessions e
    where e.attempt_id = a.id and e.quiz_id = p_id and e.started_at >= v_ouvre;
  if v_quiz.giga then
    update public.quiz_attempts set visible_le = 'infinity' where quiz_id = p_id and examen and created_at >= v_ouvre;
  end if;
  return 'ok';
end;
$$;

-- Notes des copies d'un giga examen, saisies par l'administration. Note vide = pas de copie.
-- L'élève ne voit sa note qu'à la publication du classement.
create function public.examen_notes_giga(p_quiz uuid, p_notes jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quiz public.quiz;
  v_eleve uuid;
  v_note numeric;
  l record;
begin
  select * into v_quiz from public.quiz z where z.id = p_quiz and z.giga and z.ouvre_le <= now() for update;
  if not found or jsonb_typeof(p_notes) is distinct from 'object' then return false; end if;
  for l in select key, value from jsonb_each_text(p_notes) loop
    v_eleve := l.key::uuid;
    v_note := round(nullif(l.value, '')::numeric, 2);
    if v_note < 0 or v_note > 20 then raise exception 'Note invalide.'; end if;
    if v_note is null then
      delete from public.quiz_attempts where quiz_id = p_quiz and student_id = v_eleve and examen and created_at >= v_quiz.ouvre_le;
      continue;
    end if;
    update public.quiz_attempts set score = v_note
      where quiz_id = p_quiz and student_id = v_eleve and examen and created_at >= v_quiz.ouvre_le;
    if not found then
      insert into public.quiz_attempts (student_id, quiz_id, quiz_title, subject_id, score, total, examen, visible_le)
      select p.id, p_quiz, v_quiz.title, v_quiz.subject_id, v_note, 20, true,
        case when v_quiz.classement_le is null then 'infinity'::timestamptz else now() end
      from public.profiles p where p.id = v_eleve and p.role::text = 'student' and p.level_id = v_quiz.level_id;
    end if;
  end loop;
  return true;
end;
$$;

-- Giga examen : les élèves reçoivent leur note et leur rang quand l'administration les envoie, après la fermeture.
-- Pour les autres examens, tout est visible à la fermeture.
create function public.examen_classement(p_quiz uuid, p_publier boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_quiz public.quiz;
begin
  select * into v_quiz from public.quiz z where z.id = p_quiz and z.giga and z.ferme_le <= now() for update;
  if not found then return false; end if;
  update public.quiz set classement_le = case when p_publier then now() end where id = p_quiz;
  update public.quiz_attempts set visible_le = case when p_publier then now() else 'infinity'::timestamptz end
    where quiz_id = p_quiz and examen and created_at >= v_quiz.ouvre_le;
  return true;
end;
$$;

-- Réglages du classement. « public » à faux : chaque élève voit seulement son rang.
create table public.classement_reglages (
  singleton boolean primary key default true check (singleton),
  public boolean not null default false,
  coef_quiz smallint not null default 1 check (coef_quiz between 0 and 10),
  coef_examen smallint not null default 1 check (coef_examen between 0 and 10),
  min_epreuves smallint not null default 3 check (min_epreuves between 1 and 50),
  recompense_active boolean not null default false,
  recompense_offre public.access_tier not null default 'premium' check (recompense_offre::text in ('standard', 'premium')),
  recompense_jours smallint not null default 14 check (recompense_jours between 1 and 90),
  periode_debut timestamptz not null default now(),
  check (coef_quiz + coef_examen > 0)
);
insert into public.classement_reglages default values;

create table public.classement_recompenses (
  id bigint generated always as identity primary key,
  student_id uuid not null references public.profiles(id) on delete cascade,
  periode_debut timestamptz not null,
  periode_fin timestamptz not null,
  offre public.access_tier not null,
  jours smallint not null,
  debut timestamptz not null,
  fin timestamptz not null,
  unique (student_id, periode_debut)
);
alter table public.classement_reglages enable row level security;
alter table public.classement_recompenses enable row level security;
revoke all on table public.classement_reglages, public.classement_recompenses from public, anon, authenticated;
grant select, update on table public.classement_reglages to service_role;
grant select on table public.classement_recompenses to service_role;

-- Ce que l'élève a choisi à l'inscription : toutes les matières, ou seulement certaines. Ne donne aucun accès.
create table public.inscription_choix (
  student_id uuid primary key references public.profiles(id) on delete cascade,
  matieres integer[] not null check (cardinality(matieres) between 1 and 30),
  created_at timestamptz not null default now()
);
alter table public.inscription_choix enable row level security;
revoke all on table public.inscription_choix from public, anon, authenticated;
grant select, insert, update, delete on table public.inscription_choix to service_role;

-- Liste de classe, tenue à jour toute seule : chaque élève inscrit, son offre et ses matières payées à part.
create function public.classe_liste(p_level integer default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nom', coalesce(p.full_name, 'Élève'), 'niveau', p.level_id,
      'classe', l.name, 'offre', public.current_tier(p.id), 'actives', x.actives, 'matieres', x.matieres,
      'choisies', coalesce((select to_jsonb(i.matieres) from public.inscription_choix i where i.student_id = p.id), '[]'::jsonb))
      order by p.full_name, p.id), '[]'::jsonb)
  from public.profiles p
    join public.levels l on l.id = p.level_id
    cross join lateral (
      select coalesce(jsonb_agg(distinct a.subject_id) filter (where now() < a.fin), '[]'::jsonb) actives,
        coalesce(jsonb_agg(distinct s.name), '[]'::jsonb) matieres
      from public.special_abonnements a join public.subjects s on s.id = a.subject_id
      where a.client_id = p.id and a.parcours = 'scolaire' and a.annule_le is null and a.debut <= now()
    ) x
  where p.role::text = 'student' and (p_level is null or p.level_id = p_level);
$$;

-- Moyennes sur 20 par élève et par matière. Quiz : seul le premier essai compte, car la correction est montrée ensuite.
-- Examen : la dernière copie. Sans examen précis : seulement les notes déjà visibles, depuis le début de la période.
-- p_caches : compte aussi les notes de giga examen pas encore envoyées aux élèves (tableau de l'administration).
create function public.classement_notes(p_level integer default null, p_quiz uuid default null, p_caches boolean default false)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with essais as (
    select distinct on (a.student_id, a.examen, coalesce(a.quiz_id::text, a.quiz_title))
      a.student_id, a.subject_id, a.examen, a.score / a.total * 20 as sur20, coalesce(a.visible_le, a.created_at) as le
    from public.quiz_attempts a
      join public.profiles p on p.id = a.student_id and p.role::text = 'student'
      left join public.quiz z on z.id = a.quiz_id
    where a.total > 0 and a.subject_id is not null
      and (p_level is null or p.level_id = p_level)
      and (z.id is null or z.level_id = p.level_id)
      and case when p_quiz is null then a.visible_le is null or a.visible_le <= now() or (p_caches and a.visible_le = 'infinity')
        else a.quiz_id = p_quiz and a.examen and a.created_at >= z.ouvre_le end
    order by a.student_id, a.examen, coalesce(a.quiz_id::text, a.quiz_title),
      extract(epoch from a.created_at) * case when a.examen then -1 else 1 end
  ), moyennes as (
    select e.student_id, s.name as matiere,
      avg(e.sur20) filter (where not e.examen) as quiz, count(*) filter (where not e.examen) as nb_quiz,
      avg(e.sur20) filter (where e.examen) as examen, count(*) filter (where e.examen) as nb_examens
    from essais e join public.subjects s on s.id = e.subject_id
    where p_quiz is not null or e.le >= (select r.periode_debut from public.classement_reglages r)
    group by e.student_id, s.name
  )
  select coalesce(jsonb_agg(jsonb_build_object('eleveId', m.student_id, 'matiere', m.matiere, 'quiz', m.quiz,
    'nbQuiz', m.nb_quiz, 'examen', m.examen, 'nbExamens', m.nb_examens)), '[]'::jsonb) from moyennes m;
$$;

-- Fin d'une période, puis nouvelle période. La récompense est facultative : sans gagnant désigné, rien n'est donné.
-- L'abonnement offert s'ajoute : aucun abonnement payé n'est modifié. p_debut évite une double récompense.
create function public.classement_cloturer(p_debut timestamptz, p_gagnants uuid[])
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r public.classement_reglages;
  v_plan integer;
  v_eleve uuid;
  v_famille uuid;
  v_debut timestamptz;
begin
  select * into v_r from public.classement_reglages for update;
  if v_r.periode_debut is distinct from p_debut then return 'deja'; end if;
  if coalesce(cardinality(p_gagnants), 0) > 0 then
    if not v_r.recompense_active then return 'inactive'; end if;
    select p.id into v_plan from public.plans p where p.tier = v_r.recompense_offre order by p.id limit 1;
    if v_plan is null then return 'offre'; end if;
    foreach v_eleve in array p_gagnants loop
      select p.parent_id into v_famille from public.profiles p
        where p.id = v_eleve and p.role::text = 'student' for no key update;
      if not found then raise exception 'Élève introuvable.'; end if;
      -- Même offre déjà en cours : le cadeau commence à la suite.
      select greatest(now(), max(s.ends_at)) into v_debut from public.subscriptions s
        where s.tier = v_r.recompense_offre and s.status = 'active' and s.ends_at > now()
          and (s.parent_id = v_eleve or (s.parent_id = v_famille and s.student_id is null));
      insert into public.subscriptions (parent_id, student_id, plan_id, tier, status, starts_at, ends_at)
        values (v_eleve, v_eleve, v_plan, v_r.recompense_offre, 'active', v_debut, v_debut + make_interval(days => v_r.recompense_jours));
      insert into public.classement_recompenses (student_id, periode_debut, periode_fin, offre, jours, debut, fin)
        values (v_eleve, v_r.periode_debut, now(), v_r.recompense_offre, v_r.recompense_jours, v_debut, v_debut + make_interval(days => v_r.recompense_jours));
    end loop;
  end if;
  update public.classement_reglages set periode_debut = now();
  return 'ok';
end;
$$;

-- Quiz : même fonction qu'avant, ouverte aussi à l'élève inscrit à une seule matière, pour cette matière.
-- Les examens ne comptent plus dans la limite de quiz par jour.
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
  v_score integer;
  v_total integer;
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

-- L'administration peut donner une durée : vide = quiz sans chronomètre.
drop function public.quiz_enregistrer(uuid, text, integer, integer, jsonb);
create function public.quiz_enregistrer(
  p_id uuid, p_title text, p_level integer, p_subject integer, p_questions jsonb, p_duree integer default null, p_giga boolean default false,
  p_sujet text default null, p_offre public.access_tier default 'standard')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if coalesce(p_giga, false) and char_length(trim(coalesce(p_sujet, ''))) < 20 then raise exception 'Sujet manquant.'; end if;
  if jsonb_typeof(p_questions) is distinct from 'array' or jsonb_array_length(p_questions) > 50
    or (jsonb_array_length(p_questions) = 0 and not coalesce(p_giga, false)) then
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
    insert into public.quiz (title, level_id, subject_id, duree_minutes, giga, sujet, offre)
      values (trim(p_title), p_level, p_subject, p_duree, coalesce(p_giga, false), case when p_giga then trim(p_sujet) end, p_offre) returning id into v_id;
  else
    if exists (select 1 from public.quiz z where z.id = p_id and z.published and z.duree_minutes is not null) then
      raise exception 'Examen lancé.';
    end if;
    update public.quiz set title = trim(p_title), level_id = p_level, subject_id = p_subject, duree_minutes = p_duree, giga = coalesce(p_giga, false),
      sujet = case when p_giga then trim(p_sujet) end, offre = p_offre, updated_at = now()
      where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Quiz introuvable.'; end if;
    delete from public.quiz_questions where quiz_id = v_id;
  end if;

  insert into public.quiz_questions (quiz_id, position, question, choices, correct_index, explanation, notion, points, exercice, published)
  select v_id, rang::int, q->>'question', q->'choix', (q->>'correct')::int, nullif(q->>'explication', ''), nullif(q->>'notion', ''),
    coalesce((q->>'points')::numeric, 1), nullif(q->>'exercice', ''), true
  from jsonb_array_elements(p_questions) with ordinality as t(q, rang);
  return v_id;
end;
$$;

revoke all on function public.examen_noter(uuid) from public, anon, authenticated, service_role;
revoke all on function public.examen_cloturer(uuid) from public, anon, authenticated;
revoke all on function public.examen_commencer(uuid, uuid) from public, anon, authenticated;
revoke all on function public.examen_sauver(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.examen_rendre(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.examen_lancer(uuid, timestamptz, timestamptz, text, text) from public, anon, authenticated;
revoke all on function public.quiz_enregistrer(uuid, text, integer, integer, jsonb, integer, boolean, text, public.access_tier) from public, anon, authenticated;
revoke all on function public.examen_autorise(uuid, integer, public.access_tier) from public, anon, authenticated;
revoke all on function public.examen_notes_giga(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.examen_classement(uuid, boolean) from public, anon, authenticated;
revoke all on function public.classe_liste(integer) from public, anon, authenticated;
revoke all on function public.classement_notes(integer, uuid, boolean) from public, anon, authenticated;
revoke all on function public.classement_cloturer(timestamptz, uuid[]) from public, anon, authenticated;
grant execute on function public.examen_cloturer(uuid) to service_role;
grant execute on function public.examen_commencer(uuid, uuid) to service_role;
grant execute on function public.examen_sauver(uuid, uuid, jsonb) to service_role;
grant execute on function public.examen_rendre(uuid, uuid, jsonb) to service_role;
grant execute on function public.examen_lancer(uuid, timestamptz, timestamptz, text, text) to service_role;
grant execute on function public.quiz_enregistrer(uuid, text, integer, integer, jsonb, integer, boolean, text, public.access_tier) to service_role;
grant execute on function public.examen_autorise(uuid, integer, public.access_tier) to service_role;
grant execute on function public.examen_notes_giga(uuid, jsonb) to service_role;
grant execute on function public.examen_classement(uuid, boolean) to service_role;
grant execute on function public.classe_liste(integer) to service_role;
grant execute on function public.classement_notes(integer, uuid, boolean) to service_role;
grant execute on function public.classement_cloturer(timestamptz, uuid[]) to service_role;

commit;
