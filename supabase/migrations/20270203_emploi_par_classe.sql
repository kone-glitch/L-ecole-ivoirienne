-- Emploi du temps officiel de chaque classe, et une date d'ouverture par leçon, calée sur cet emploi du temps.
-- Jours : 1 = lundi ... 7 = dimanche. Heures d'Abidjan (UTC toute l'année).
begin;

-- Deux matières à la même heure : l'élève suit celle de son choix (allemand ou espagnol).
create table public.emploi_classes (
  level_id integer not null references public.levels(id) on delete cascade,
  jour smallint not null check (jour between 1 and 7),
  heure time not null check (heure between '05:00' and '22:00'),
  subject_id integer not null references public.subjects(id) on delete cascade,
  primary key (level_id, jour, heure, subject_id)
);
-- Avant cette date, ou sans date, aucune séance n'est créée pour la classe. Une date à venir sert aussi de pause.
create table public.emploi_debuts (
  level_id integer primary key references public.levels(id) on delete cascade,
  debut date not null
);
-- resources.publier_le est vidé à la publication : la date prévue reste ici, pour savoir quelle leçon va avec quelle séance.
create table public.lecons_calendrier (
  level_id integer not null references public.levels(id) on delete cascade,
  subject_id integer not null references public.subjects(id) on delete cascade,
  lecon_no smallint not null,
  le timestamptz not null,
  primary key (level_id, subject_id, lecon_no)
);
alter table public.seances_cours add column lecon_no smallint check (lecon_no between 1 and 200);

alter table public.emploi_classes enable row level security;
alter table public.emploi_debuts enable row level security;
alter table public.lecons_calendrier enable row level security;
revoke all on table public.emploi_classes, public.emploi_debuts, public.lecons_calendrier from public, anon, authenticated;
grant select, insert, update, delete on table public.emploi_classes, public.emploi_debuts, public.lecons_calendrier to service_role;

-- Toute date donnée à une leçon, depuis n'importe quel écran, est recopiée au calendrier.
create function public.lecon_calendrier() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.lecon_no is null or new.subject_id is null then return null; end if;
  if new.publier_le is not null then
    insert into public.lecons_calendrier (level_id, subject_id, lecon_no, le) values (new.level_id, new.subject_id, new.lecon_no, new.publier_le)
      on conflict (level_id, subject_id, lecon_no) do update set le = excluded.le;
  elsif not new.published then
    delete from public.lecons_calendrier c where c.level_id = new.level_id and c.subject_id = new.subject_id and c.lecon_no = new.lecon_no
      and not exists (select 1 from public.resources r where r.level_id = c.level_id and r.subject_id = c.subject_id and r.lecon_no = c.lecon_no
        and (r.published or r.publier_le is not null));
  end if;
  return null;
end;
$$;
create trigger lecon_calendrier after update of publier_le, published on public.resources
  for each row when (old.publier_le is distinct from new.publier_le or old.published is distinct from new.published)
  execute function public.lecon_calendrier();
insert into public.lecons_calendrier (level_id, subject_id, lecon_no, le)
  select r.level_id, r.subject_id, r.lecon_no, min(r.publier_le) from public.resources r
  where r.publier_le is not null and r.lecon_no is not null and r.subject_id is not null group by 1, 2, 3;

-- Donne à chaque leçon la date de la prochaine séance de sa matière, dans l'ordre des numéros, à partir de la leçon 1.
-- Une leçon déjà ouverte reste ouverte : elle est seulement prévue en séance, si elle n'y a pas encore été donnée.
create function public.emploi_programmer(p_level integer, p_debut date) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_ici timestamp := now() at time zone 'Africa/Abidjan';
  v_bilan jsonb;
begin
  if p_debut is null or p_debut < v_ici::date or p_debut > v_ici::date + 365 then raise exception 'DATE'; end if;
  if not exists (select 1 from public.emploi_classes e where e.level_id = p_level) then raise exception 'GRILLE'; end if;
  insert into public.emploi_debuts (level_id, debut) values (p_level, p_debut) on conflict (level_id) do update set debut = excluded.debut;
  with lecons as (
    select r.subject_id, r.lecon_no, row_number() over (partition by r.subject_id order by r.lecon_no) rang, bool_or(r.published) ouverte
    from public.resources r where r.level_id = p_level and r.lecon_no is not null
    group by r.subject_id, r.lecon_no having not bool_or(r.published)
      or not exists (select 1 from public.lecons_calendrier c where c.level_id = p_level and c.subject_id = r.subject_id
        and c.lecon_no = r.lecon_no and c.le <= now())),
  places as (
    select e.subject_id, d::date + e.heure as le, row_number() over (partition by e.subject_id order by d::date + e.heure) rang
    from generate_series(p_debut::timestamp, p_debut::timestamp + interval '360 days', interval '1 day') d
      join public.emploi_classes e on e.level_id = p_level and e.jour = extract(isodow from d)
    where d::date + e.heure > v_ici),
  dates as (select l.subject_id, l.lecon_no, l.ouverte, p.le from lecons l join places p using (subject_id, rang)),
  ecrit as (
    update public.resources r set publier_le = d.le at time zone 'Africa/Abidjan' from dates d
    where r.level_id = p_level and r.subject_id = d.subject_id and r.lecon_no = d.lecon_no and not d.ouverte returning 1),
  prevu as (
    insert into public.lecons_calendrier (level_id, subject_id, lecon_no, le)
      select p_level, d.subject_id, d.lecon_no, d.le at time zone 'Africa/Abidjan' from dates d where d.ouverte
      on conflict (level_id, subject_id, lecon_no) do update set le = excluded.le)
  select jsonb_build_object('lecons', (select count(*) from dates), 'premiere', (select min(le) from dates),
    'derniere', (select max(le) from dates), 'textes', (select count(*) from ecrit)) into v_bilan;
  return v_bilan;
end;
$$;

-- Inscrit l'élève à l'emploi du temps de sa classe, pour les seules matières de son offre.
-- Résultats : ok, abonnement, langue (il doit choisir entre deux matières), aucun (sa classe n'a pas d'emploi du temps).
create function public.emploi_suivre(p_student uuid, p_langue integer default null) returns text language plpgsql security definer set search_path = '' as $$
declare
  v_level integer;
  v_ici timestamp := now() at time zone 'Africa/Abidjan';
begin
  select p.level_id into v_level from public.profiles p where p.id = p_student and p.role::text = 'student' for update;
  if not exists (select 1 from public.emploi_classes e where e.level_id = v_level) then return 'aucun'; end if;
  create temp table if not exists emploi_choix (jour smallint, heure time, subject_id integer) on commit drop;
  truncate pg_temp.emploi_choix;
  insert into pg_temp.emploi_choix select e.jour, e.heure, e.subject_id
    from public.emploi_classes e join public.cours_matieres(p_student) m on m.subject_id = e.subject_id where e.level_id = v_level;
  if not exists (select 1 from pg_temp.emploi_choix) then return 'abonnement'; end if;
  -- Deux matières à la même heure : le choix reçu, sinon celle déjà suivie.
  delete from pg_temp.emploi_choix a
    where exists (select 1 from pg_temp.emploi_choix b where b.jour = a.jour and b.heure = a.heure and b.subject_id <> a.subject_id
      and (b.subject_id = p_langue or (p_langue is null
        and exists (select 1 from public.emploi_creneaux c where c.student_id = p_student and c.subject_id = b.subject_id)
        and not exists (select 1 from public.emploi_creneaux c where c.student_id = p_student and c.subject_id = a.subject_id))));
  if exists (select 1 from pg_temp.emploi_choix group by jour, heure having count(*) > 1) then return 'langue'; end if;

  insert into public.emplois_du_temps (student_id, heure, jours)
    select p_student, least(min(heure), time '20:00'), array_agg(distinct jour order by jour) from pg_temp.emploi_choix
    on conflict (student_id) do update set heure = excluded.heure, jours = excluded.jours, modifie_le = now();
  delete from public.emploi_creneaux where student_id = p_student;
  insert into public.emploi_creneaux (student_id, jour, heure, subject_id) select p_student, jour, heure, subject_id from pg_temp.emploi_choix;
  delete from public.seances_cours s where s.student_id = p_student and s.etat = 'a_faire' and s.jour = v_ici::date and s.heure > v_ici::time;
  perform public.seances_du_jour(p_student);
  return 'ok';
end;
$$;

-- Remplace l'emploi du temps d'une classe. Les élèves déjà inscrits et les leçons déjà datées suivent.
-- p_creneaux : [{"jour": 1, "heure": "18:00", "matiere": 3}]. Résultats : ok, invalide.
create function public.emploi_classe_regler(p_level integer, p_creneaux jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare v_debut date;
begin
  if jsonb_typeof(p_creneaux) is distinct from 'array' or jsonb_array_length(p_creneaux) not between 1 and 40
    or exists (select 1 from jsonb_to_recordset(p_creneaux) as c(jour smallint, heure time, matiere integer)
      where c.jour is null or c.jour not between 1 and 7 or c.heure is null or c.heure not between '05:00' and '22:00'
        or not exists (select 1 from public.level_subjects l where l.level_id = p_level and l.subject_id = c.matiere))
    or exists (select 1 from jsonb_to_recordset(p_creneaux) as c(jour smallint, heure time, matiere integer) group by c.jour, c.heure having count(*) > 2)
    or exists (select 1 from jsonb_to_recordset(p_creneaux) as c(jour smallint, heure time, matiere integer) group by c.jour, c.heure, c.matiere having count(*) > 1)
  then return 'invalide'; end if;
  -- Une matière retirée n'ouvre plus ses leçons toute seule.
  update public.resources r set publier_le = null where r.level_id = p_level and r.publier_le is not null
    and r.subject_id in (select e.subject_id from public.emploi_classes e where e.level_id = p_level)
    and r.subject_id not in (select c.matiere from jsonb_to_recordset(p_creneaux) as c(matiere integer));
  delete from public.lecons_calendrier k where k.level_id = p_level and k.le > now()
    and k.subject_id not in (select c.matiere from jsonb_to_recordset(p_creneaux) as c(matiere integer));
  delete from public.emploi_classes where level_id = p_level;
  insert into public.emploi_classes (level_id, jour, heure, subject_id)
    select p_level, c.jour, c.heure, c.matiere from jsonb_to_recordset(p_creneaux) as c(jour smallint, heure time, matiere integer);
  perform public.emploi_suivre(e.student_id) from public.emplois_du_temps e join public.profiles p on p.id = e.student_id where p.level_id = p_level;
  select greatest(d.debut, (now() at time zone 'Africa/Abidjan')::date) into v_debut from public.emploi_debuts d where d.level_id = p_level;
  if v_debut is not null then perform public.emploi_programmer(p_level, v_debut); end if;
  return 'ok';
end;
$$;

-- Leçon écrite de la séance : celle déjà donnée, sinon celle prévue à cette heure, sinon la première leçon ouverte jamais suivie.
-- null : aucune leçon écrite.
create function public.seance_lecon(p_student uuid, p_seance uuid) returns smallint language plpgsql security definer set search_path = '' as $$
declare
  v_s public.seances_cours;
  v_level integer;
  v_no smallint;
begin
  select * into v_s from public.seances_cours s where s.id = p_seance and s.student_id = p_student;
  if not found then return null; end if;
  if v_s.lecon_no is not null then return v_s.lecon_no; end if;
  select p.level_id into v_level from public.profiles p where p.id = p_student;
  -- L'élève peut arriver à l'heure pile, quelques secondes avant la tâche qui ouvre les leçons.
  perform public.lecons_publier_dues();
  select c.lecon_no into v_no from public.lecons_calendrier c
    where c.level_id = v_level and c.subject_id = v_s.subject_id and c.le at time zone 'Africa/Abidjan' = v_s.jour + v_s.heure
      and exists (select 1 from public.resources r where r.level_id = c.level_id and r.subject_id = c.subject_id and r.lecon_no = c.lecon_no and r.published)
    order by c.lecon_no limit 1;
  if v_no is null then
    select min(r.lecon_no) into v_no from public.resources r
      where r.level_id = v_level and r.subject_id = v_s.subject_id and r.published and r.lecon_no is not null
        and not exists (select 1 from public.seances_cours s where s.student_id = p_student and s.subject_id = v_s.subject_id and s.lecon_no = r.lecon_no);
  end if;
  return v_no;
end;
$$;

-- Aucune séance avant le début fixé pour la classe. Le reste est inchangé.
create or replace function public.seances_du_jour(p_student uuid) returns void language sql security definer set search_path = '' as $$
  insert into public.seances_cours (student_id, jour, heure, subject_id)
  select c.student_id, x.ici::date, c.heure, c.subject_id
  from (select now() at time zone 'Africa/Abidjan' as ici) x
    join public.emploi_creneaux c on c.student_id = p_student and c.jour = extract(isodow from x.ici)
    join public.emplois_du_temps e on e.student_id = c.student_id
    join public.cours_matieres(p_student) m on m.subject_id = c.subject_id
    join public.profiles p on p.id = c.student_id
  -- Emploi du temps créé aujourd'hui après l'heure du cours : pas de cours manqué d'office.
  where not ((e.modifie_le at time zone 'Africa/Abidjan')::date = x.ici::date and c.heure < (e.modifie_le at time zone 'Africa/Abidjan')::time)
    and (not exists (select 1 from public.emploi_classes k where k.level_id = p.level_id)
      or exists (select 1 from public.emploi_debuts d where d.level_id = p.level_id and d.debut <= x.ici::date))
  on conflict (student_id, jour, heure) do nothing;
$$;

-- Une leçon écrite garde son propre numéro. Le reste de la règle est inchangé : elle passe dans seance_numero.
create function public.seance_numero_lecon() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.lecon_no is not null then new.numero := new.lecon_no; end if;
  return new;
end;
$$;
-- Les déclencheurs d'un même moment s'exécutent dans l'ordre de leur nom : celui-ci passe après seance_numero.
create trigger seance_numero_lecon before insert or update of titre, lecon_no, student_id, subject_id on public.seances_cours
  for each row execute function public.seance_numero_lecon();

revoke all on function public.lecon_calendrier(), public.emploi_programmer(integer, date), public.emploi_suivre(uuid, integer),
  public.emploi_classe_regler(integer, jsonb), public.seance_lecon(uuid, uuid), public.seance_numero_lecon() from public, anon, authenticated;
grant execute on function public.emploi_programmer(integer, date), public.emploi_suivre(uuid, integer),
  public.emploi_classe_regler(integer, jsonb), public.seance_lecon(uuid, uuid) to service_role;

-- Emplois du temps de départ : 3e et Terminales générales, 4 séances par semaine
-- (lundi, mercredi, vendredi, samedi), 2 ou 3 cours par séance. Les autres jours sont libres. Aucune leçon n'est datée ici.
insert into public.emploi_classes (level_id, jour, heure, subject_id)
  select l.id, g.jour, g.heure::time, s.id
  from (values
    ('3EME', 1, '18:00', 'maths'), ('3EME', 1, '18:55', 'pc'), ('3EME', 1, '19:50', 'anglais'),
    ('3EME', 3, '18:00', 'francais'), ('3EME', 3, '18:55', 'svt'), ('3EME', 3, '19:50', 'allemand'), ('3EME', 3, '19:50', 'espagnol'),
    ('3EME', 5, '18:00', 'maths'), ('3EME', 5, '18:55', 'hg'), ('3EME', 5, '19:50', 'edhc'),
    ('3EME', 6, '18:00', 'francais'), ('3EME', 6, '18:55', 'pc'),
    ('TLE_CD', 1, '18:00', 'maths'), ('TLE_CD', 1, '18:55', 'pc'), ('TLE_CD', 1, '19:50', 'anglais'),
    ('TLE_CD', 3, '18:00', 'francais'), ('TLE_CD', 3, '18:55', 'svt'), ('TLE_CD', 3, '19:50', 'philo'),
    ('TLE_CD', 5, '18:00', 'maths'), ('TLE_CD', 5, '18:55', 'hg'), ('TLE_CD', 5, '19:50', 'svt'),
    ('TLE_CD', 6, '18:00', 'francais'), ('TLE_CD', 6, '18:55', 'pc'),
    ('TLE_A', 1, '18:00', 'maths'), ('TLE_A', 1, '18:55', 'philo'), ('TLE_A', 1, '19:50', 'anglais'),
    ('TLE_A', 3, '18:00', 'francais'), ('TLE_A', 3, '18:55', 'hg'), ('TLE_A', 3, '19:50', 'allemand'), ('TLE_A', 3, '19:50', 'espagnol'),
    ('TLE_A', 5, '18:00', 'francais'), ('TLE_A', 5, '18:55', 'maths'), ('TLE_A', 5, '19:50', 'svt'),
    ('TLE_A', 6, '18:00', 'philo'), ('TLE_A', 6, '18:55', 'hg')
  ) g(grille, jour, heure, matiere)
  join public.levels l on l.code = any (case g.grille when 'TLE_CD' then array['TLE_C', 'TLE_D'] when 'TLE_A' then array['TLE_A1', 'TLE_A2'] else array[g.grille] end)
  join public.subjects s on s.slug = g.matiere
  join public.level_subjects x on x.level_id = l.id and x.subject_id = s.id;

commit;
