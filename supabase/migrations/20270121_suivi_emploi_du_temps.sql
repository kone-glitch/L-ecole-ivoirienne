-- 1. Leçon facultative sur un quiz, jamais sur un examen.
-- 2. Base légère : la note et un petit bilan restent ; le corrigé complet est effacé après 30 jours.
-- 3. Emploi du temps strict de l'élève et cours du jour (Standard, Premium, LEI Spécial ; pas Gratuit).
-- Aucune note existante n'est modifiée ni supprimée.
begin;

-- 1. Leçon
alter table public.quiz add column lecon text check (char_length(lecon) between 1 and 120);
create function public.quiz_lecon() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.duree_minutes is not null then new.lecon := null; end if;
  return new;
end;
$$;
create trigger quiz_lecon before insert or update on public.quiz for each row execute function public.quiz_lecon();

-- 2. Bilan : {"justes": 3, "fausses": 1, "sautees": 2, "notions": {"Thalès": 2}}. « notions » compte les réponses fausses ou sautées.
alter table public.quiz_attempts add column bilan jsonb;
create function public.quiz_bilan() returns trigger language plpgsql set search_path = '' as $$
begin
  if jsonb_typeof(new.detail) = 'array' and jsonb_array_length(new.detail) > 0 then
    select jsonb_build_object(
      'justes', count(*) filter (where l->>'choisi' = l->>'correct'),
      'fausses', count(*) filter (where l->>'choisi' <> l->>'correct'),
      'sautees', count(*) filter (where l->>'choisi' is null),
      'notions', coalesce((select jsonb_object_agg(x.notion, x.n) from (
        select m->>'notion' as notion, count(*) as n from jsonb_array_elements(new.detail) m
        where m->>'notion' is not null and m->>'choisi' is distinct from m->>'correct' group by 1) x), '{}'::jsonb))
    into new.bilan from jsonb_array_elements(new.detail) l;
  end if;
  return new;
end;
$$;
create trigger quiz_bilan before insert or update of detail on public.quiz_attempts for each row execute function public.quiz_bilan();
-- Copies déjà en base : sans bilan, leurs notions à revoir disparaîtraient et leur corrigé ne serait jamais effacé.
update public.quiz_attempts set detail = detail where detail is not null and bilan is null;

-- La copie de travail d'un examen ne sert plus après la correction.
create function public.examen_session_vider() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.termine then new.sujet := '[]'::jsonb; new.reponses := '{}'::jsonb; end if;
  return new;
end;
$$;
create trigger examen_session_vider before update on public.examen_sessions for each row execute function public.examen_session_vider();

-- 30 jours après l'épreuve, ou après la fermeture de l'examen.
create function public.copies_alleger() returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  update public.quiz_attempts set detail = null
    where detail is not null and bilan is not null and greatest(created_at, visible_le) < now() - interval '30 days';
  get diagnostics v_n = row_count;
  -- Le texte des cours du jour aussi : l'élève garde son fichier, la base garde le titre, la date et l'état.
  delete from public.conversations c using public.seances_cours s
    where s.conversation_id = c.id and s.jour < (now() - interval '30 days')::date
      and not exists (select 1 from public.messages m where m.conversation_id = c.id and m.created_at > now() - interval '30 days');
  return v_n;
end;
$$;

-- 3. Emploi du temps. Jours : 1 = lundi ... 7 = dimanche. Heures d'Abidjan.
create table public.emplois_du_temps (
  student_id uuid primary key references public.profiles(id) on delete cascade,
  heure time not null check (heure between '05:00' and '20:00'),
  jours smallint[] not null,
  modifie_le timestamptz not null default now()
);
create table public.emploi_creneaux (
  student_id uuid not null references public.emplois_du_temps(student_id) on delete cascade,
  jour smallint not null check (jour between 1 and 7),
  heure time not null,
  subject_id integer not null references public.subjects(id),
  primary key (student_id, jour, heure)
);
create table public.seances_cours (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  jour date not null,
  heure time not null,
  subject_id integer not null references public.subjects(id),
  titre text check (char_length(titre) <= 160),
  etat text not null default 'a_faire' check (etat in ('a_faire', 'commencee', 'faite')),
  commence_le timestamptz,
  fini_le timestamptz,
  conversation_id uuid references public.conversations(id) on delete set null,
  unique (student_id, jour, heure)
);
alter table public.emplois_du_temps enable row level security;
alter table public.emploi_creneaux enable row level security;
alter table public.seances_cours enable row level security;
revoke all on table public.emplois_du_temps, public.emploi_creneaux, public.seances_cours from public, anon, authenticated;
grant select, insert, update, delete on table public.emplois_du_temps, public.emploi_creneaux, public.seances_cours to service_role;

-- Matières que l'élève suit : toutes celles de sa classe, ou celles payées à part. Vide pour l'offre Gratuit.
create function public.cours_matieres(p_student uuid)
returns table (subject_id integer, coefficient numeric)
language sql stable security definer set search_path = '' as $$
  select ls.subject_id, ls.coefficient::numeric
  from public.profiles p join public.level_subjects ls on ls.level_id = p.level_id
  where p.id = p_student and p.role::text = 'student'
    and (public.current_tier(p_student)::text in ('standard', 'premium')
      or exists (select 1 from public.special_abonnements a
        where a.client_id = p_student and a.subject_id = ls.subject_id and a.parcours = 'scolaire'
          and a.annule_le is null and now() >= a.debut and now() < a.fin));
$$;

-- Crée les cours d'aujourd'hui. Un cours passé resté « a_faire » est donc un cours manqué.
create function public.seances_du_jour(p_student uuid) returns void language sql security definer set search_path = '' as $$
  insert into public.seances_cours (student_id, jour, heure, subject_id)
  select c.student_id, x.ici::date, c.heure, c.subject_id
  from (select now() at time zone 'Africa/Abidjan' as ici) x
    join public.emploi_creneaux c on c.student_id = p_student and c.jour = extract(isodow from x.ici)
    join public.emplois_du_temps e on e.student_id = c.student_id
    join public.cours_matieres(p_student) m on m.subject_id = c.subject_id
  -- Emploi du temps créé aujourd'hui après l'heure du cours : pas de cours manqué d'office.
  where not ((e.modifie_le at time zone 'Africa/Abidjan')::date = x.ici::date and c.heure < (e.modifie_le at time zone 'Africa/Abidjan')::time)
  on conflict (student_id, jour, heure) do nothing;
$$;
create function public.seances_du_jour_tous() returns void language plpgsql security definer set search_path = '' as $$
begin
  -- current_tier répond « gratuit » pour tout le monde hors du serveur : la tâche de nuit se déclare donc comme lui,
  -- le temps de cette transaction. Fonction fermée à tous, sauf au planificateur.
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform public.seances_du_jour(e.student_id) from public.emplois_du_temps e;
end;
$$;

-- p_creneaux : [{"jour": 1, "heure": "18:00", "matiere": 3}]. Un changement par semaine, sauf si les matières suivies ont changé.
-- Résultats : ok, abonnement, attente, invalide.
create function public.emploi_enregistrer(p_student uuid, p_heure time, p_jours smallint[], p_creneaux jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare v_matieres integer[];
begin
  perform 1 from public.profiles p where p.id = p_student and p.role::text = 'student' for update;
  if not found then return 'abonnement'; end if;
  select array_agg(m.subject_id order by m.subject_id) into v_matieres from public.cours_matieres(p_student) m;
  if v_matieres is null then return 'abonnement'; end if;
  if exists (select 1 from public.emplois_du_temps e where e.student_id = p_student and e.modifie_le > now() - interval '7 days')
    and v_matieres = (select array_agg(distinct c.subject_id order by c.subject_id) from public.emploi_creneaux c where c.student_id = p_student)
  then return 'attente'; end if;
  if p_heure is null or p_heure not between '05:00' and '20:00' or jsonb_typeof(p_creneaux) is distinct from 'array'
    or jsonb_array_length(p_creneaux) not between 1 and 28
    or exists (select 1 from jsonb_to_recordset(p_creneaux) as c(jour smallint, heure time, matiere integer)
      where c.jour is null or c.heure is null or c.heure < p_heure or not (c.jour = any(p_jours)) or c.matiere is null or not (c.matiere = any(v_matieres)))
  then return 'invalide'; end if;

  insert into public.emplois_du_temps (student_id, heure, jours) values (p_student, p_heure, p_jours)
    on conflict (student_id) do update set heure = excluded.heure, jours = excluded.jours, modifie_le = now();
  delete from public.emploi_creneaux where student_id = p_student;
  insert into public.emploi_creneaux (student_id, jour, heure, subject_id)
    select p_student, c.jour, c.heure, c.matiere from jsonb_to_recordset(p_creneaux) as c(jour smallint, heure time, matiere integer);
  -- Les cours d'aujourd'hui dont l'heure n'est pas passée suivent le nouvel emploi du temps.
  delete from public.seances_cours s where s.student_id = p_student and s.etat = 'a_faire'
    and s.jour = (now() at time zone 'Africa/Abidjan')::date and s.heure > (now() at time zone 'Africa/Abidjan')::time;
  perform public.seances_du_jour(p_student);
  return 'ok';
end;
$$;

-- Ouvre le cours : le jour même, à partir de l'heure prévue. Résultats : ok, tot, passee, abonnement, introuvable.
create function public.seance_commencer(p_student uuid, p_seance uuid) returns text language plpgsql security definer set search_path = '' as $$
declare
  v_s public.seances_cours;
  v_ici timestamp := now() at time zone 'Africa/Abidjan';
begin
  select * into v_s from public.seances_cours s where s.id = p_seance and s.student_id = p_student for update;
  if not found then return 'introuvable'; end if;
  if not exists (select 1 from public.cours_matieres(p_student) m where m.subject_id = v_s.subject_id) then return 'abonnement'; end if;
  if v_s.jour < v_ici::date then return 'passee'; end if;
  if v_s.jour > v_ici::date or v_s.heure > v_ici::time then return 'tot'; end if;
  if v_s.etat = 'a_faire' then
    update public.seances_cours set etat = 'commencee', commence_le = now() where id = p_seance;
  end if;
  return 'ok';
end;
$$;

-- L'élève dit qu'il a fini. Impossible tant que le cours n'a pas été donné (titre vide).
create function public.seance_finir(p_student uuid, p_seance uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.seances_cours set etat = 'faite', fini_le = now()
    where id = p_seance and student_id = p_student and etat = 'commencee' and titre is not null;
  return found;
end;
$$;

revoke all on function public.quiz_lecon(), public.quiz_bilan(), public.examen_session_vider(), public.copies_alleger(), public.seances_du_jour_tous(),
  public.cours_matieres(uuid), public.seances_du_jour(uuid), public.emploi_enregistrer(uuid, time, smallint[], jsonb),
  public.seance_commencer(uuid, uuid), public.seance_finir(uuid, uuid) from public, anon, authenticated;
grant execute on function public.copies_alleger(), public.cours_matieres(uuid), public.seances_du_jour(uuid),
  public.emploi_enregistrer(uuid, time, smallint[], jsonb), public.seance_commencer(uuid, uuid), public.seance_finir(uuid, uuid) to service_role;

-- Chaque nuit : préparer les cours du jour et alléger les copies. Seulement si le planificateur de la base est installé.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('cours-du-jour', '5 0 * * *', 'select public.seances_du_jour_tous()');
    perform cron.schedule('copies-alleger', '30 3 * * *', 'select public.copies_alleger()');
  end if;
end;
$$;

commit;
