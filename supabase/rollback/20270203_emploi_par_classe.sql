-- Retour en arrière, après avoir remis l'ancien code du site.
-- Les leçons gardent leur état et leur date ; les emplois du temps des élèves restent enregistrés.
begin;
create or replace function public.seances_du_jour(p_student uuid) returns void language sql security definer set search_path = '' as $$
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
drop trigger seance_numero_lecon on public.seances_cours;
drop trigger lecon_calendrier on public.resources;
drop function public.seance_numero_lecon();
drop function public.lecon_calendrier();
drop function public.seance_lecon(uuid, uuid);
drop function public.emploi_classe_regler(integer, jsonb);
drop function public.emploi_suivre(uuid, integer);
drop function public.emploi_programmer(integer, date);
alter table public.seances_cours drop column lecon_no;
drop table public.lecons_calendrier, public.emploi_debuts, public.emploi_classes;
commit;
