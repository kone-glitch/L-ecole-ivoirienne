-- Nécessite 20270119 et 20270121. À appliquer AVANT le code.
-- 1. Classes et séries techniques et artistiques, avec leurs matières.
-- 2. Numéro de leçon sur les fiches, les quiz et les cours du jour.
-- 3. LEI Spécial : deux formules (semaine et mois) et un prix par matière. La vente reste fermée.
-- Aucune classe, note ou abonnement existant n'est supprimé. Les prix Standard et Premium ne changent pas.
begin;

-- L'administration alloue les identifiants après verrouillage de ces tables.
lock table public.levels, public.subjects, public.level_subjects in share row exclusive mode;

-- 1. Séries du BAC 2026 : A1, A2, C, D ; B, E, F1, F2, F3, F4, F7, G1, G2 ; H1, H2, H3.
--    Secondes techniques du ministère : AB, T1, T2, T3, F2, G1, G2.
insert into public.levels (id, code, name, cycle, exam, is_open, position) overriding system value
select (select coalesce(max(id), 0) from public.levels) + row_number() over (order by x.position, x.code),
  x.code, x.name, 'lycee', x.exam::public.exam_type, true, x.position
from (values
  ('2NDE_AB', 'Seconde AB', 'AUCUN', 63), ('2NDE_T1', 'Seconde T1', 'AUCUN', 64), ('2NDE_T2', 'Seconde T2', 'AUCUN', 65),
  ('2NDE_T3', 'Seconde T3', 'AUCUN', 66), ('2NDE_F2', 'Seconde F2', 'AUCUN', 67), ('2NDE_G1', 'Seconde G1', 'AUCUN', 68),
  ('2NDE_G2', 'Seconde G2', 'AUCUN', 69),
  ('1ERE_A1', 'Première A1', 'AUCUN', 71), ('1ERE_A2', 'Première A2', 'AUCUN', 71),
  ('1ERE_B', 'Première B', 'AUCUN', 74), ('1ERE_E', 'Première E', 'AUCUN', 75),
  ('1ERE_F1', 'Première F1', 'AUCUN', 76), ('1ERE_F2', 'Première F2', 'AUCUN', 76), ('1ERE_F3', 'Première F3', 'AUCUN', 76),
  ('1ERE_F4', 'Première F4', 'AUCUN', 76), ('1ERE_F7', 'Première F7', 'AUCUN', 76),
  ('1ERE_G1', 'Première G1', 'AUCUN', 77), ('1ERE_G2', 'Première G2', 'AUCUN', 77),
  ('1ERE_H1', 'Première H1', 'AUCUN', 78), ('1ERE_H2', 'Première H2', 'AUCUN', 78), ('1ERE_H3', 'Première H3', 'AUCUN', 78),
  ('TLE_F7', 'Terminale F7', 'BAC', 80),
  ('TLE_H1', 'Terminale H1', 'BAC', 81), ('TLE_H2', 'Terminale H2', 'BAC', 81), ('TLE_H3', 'Terminale H3', 'BAC', 81)
) x(code, name, exam, position)
where not exists (select 1 from public.levels l where upper(l.code) = x.code);

-- Une classe déjà configurée garde exactement ses matières et coefficients.
create temporary table lei_series_a_initialiser on commit drop as
select l.id from public.levels l
where l.code ~ '^(2NDE_(AB|T[1-3]|F2|G[12])|1ERE_(A[12]|B|E|F[1-4]|F7|G[12]|H[1-3])|TLE_(F7|H[1-3]))$'
  and not exists (select 1 from public.level_subjects x where x.level_id = l.id);

with ajouts as (
insert into public.subjects (id, slug, name) overriding system value
select (select coalesce(max(id), 0) from public.subjects) + row_number() over (order by x.slug), x.slug, x.name
from (values
  ('biochimie', 'Biochimie'), ('comptabilite', 'Comptabilité'), ('construction-mecanique', 'Construction mécanique'),
  ('dessin-technique', 'Dessin technique'), ('droit', 'Droit'), ('economie', 'Économie'), ('electronique', 'Électronique'),
  ('electrotechnique', 'Électrotechnique'), ('genie-civil', 'Génie civil'), ('secretariat', 'Secrétariat'),
  ('arts-plastiques', 'Arts plastiques'), ('musique', 'Musique'), ('art-dramatique', 'Art dramatique'), ('informatique', 'Informatique')
) x(slug, name)
where not exists (select 1 from public.subjects s where lower(s.slug) = x.slug or lower(s.name) = lower(x.name))
returning id, slug
)
insert into public.special_agents (subject_id, agent_id)
select s.id, 'newton' from ajouts s
where s.slug in ('biochimie', 'construction-mecanique', 'dessin-technique', 'electronique', 'electrotechnique', 'genie-civil');

-- Matières communes des séries ajoutées, sans remplacer les réglages existants.
insert into public.level_subjects (level_id, subject_id, coefficient)
select l.id, s.id, 1 from public.levels l cross join public.subjects s
where l.id in (select id from lei_series_a_initialiser)
  and (s.slug in ('maths', 'francais', 'hg', 'edhc', 'anglais', 'pc', 'allemand', 'espagnol')
    or s.slug = 'svt' and l.code !~ '_(E|F[1-4]|G[12]|T[12])$'
    or s.slug = 'philo' and l.code not like '2NDE%');
-- Matières propres à chaque série technique. L'administration peut les changer, classe par classe.
insert into public.level_subjects (level_id, subject_id, coefficient)
select l.id, s.id, 1 from (values
  ('_(AB|B|G1|G2)$', 'economie'), ('_(G1|G2)$', 'droit'), ('_G2$', 'comptabilite'), ('_G1$', 'secretariat'),
  ('_G[12]$', 'informatique'), ('_(E|T1|T2|F1|F3|F4)$', 'dessin-technique'), ('_(E|F1)$', 'construction-mecanique'), ('_F2$', 'electronique'),
  ('_F3$', 'electrotechnique'), ('_(T2|F4)$', 'genie-civil'), ('_(T3|F7)$', 'biochimie'),
  ('_H1$', 'arts-plastiques'), ('_H2$', 'musique'), ('_H3$', 'art-dramatique')
) x(series, slug)
  join public.levels l on l.code ~ x.series
  join public.subjects s on s.slug = x.slug
where l.id in (select id from lei_series_a_initialiser)
  and not exists (select 1 from public.level_subjects y where y.level_id = l.id and y.subject_id = s.id);

-- 2. Numéro de leçon, pour que l'élève se retrouve : « Leçon 1 : Les nombres complexes ».
alter table public.resources add column lecon_no smallint check (lecon_no between 1 and 200);
alter table public.quiz add column lecon_no smallint check (lecon_no between 1 and 200);
alter table public.seances_cours add column numero smallint check (numero > 0);

-- Un examen ne dit jamais ses leçons.
create or replace function public.quiz_lecon() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.duree_minutes is not null then new.lecon := null; new.lecon_no := null; end if;
  return new;
end;
$$;

-- Cours du jour : rang dans le programme validé de la classe, sinon ordre des leçons reçues par l'élève dans la matière.
-- Une leçon reprise un autre jour garde son numéro. Un titre de repli (« Cours du 16 décembre ») n'est pas une leçon.
create function public.seance_numero() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.titre is null or new.titre ~ '^Cours du [0-9]' then new.numero := null; return new; end if;
  -- Deux cours créés simultanément pour la même matière ne reçoivent pas le même numéro.
  -- Le rattrapage ci-dessous conserve le verrou exclusif pris par ALTER TABLE.
  if tg_op = 'INSERT' or new.titre is distinct from old.titre
    or new.student_id is distinct from old.student_id or new.subject_id is distinct from old.subject_id then
    perform pg_advisory_xact_lock(hashtextextended(new.student_id::text || ':' || new.subject_id::text, 0));
  end if;
  select x.rang into new.numero from (
    select c.title, row_number() over (order by c.position, c.id) as rang
    from public.chapters c join public.profiles p on p.id = new.student_id and p.level_id = c.level_id
    where c.subject_id = new.subject_id and c.validated_at is not null) x
  where lower(left(x.title, 160)) = lower(new.titre) order by x.rang limit 1;
  if new.numero is null then
    select min(s.numero) into new.numero from public.seances_cours s
    where s.student_id = new.student_id and s.subject_id = new.subject_id and s.id <> new.id and lower(s.titre) = lower(new.titre);
  end if;
  if new.numero is null then
    -- Réserve les numéros du programme validé aux titres qui y figurent.
    select greatest(
      (select coalesce(max(s.numero), 0) from public.seances_cours s
        where s.student_id = new.student_id and s.subject_id = new.subject_id and s.id <> new.id),
      (select count(*) from public.chapters c join public.profiles p on p.id = new.student_id and p.level_id = c.level_id
        where c.subject_id = new.subject_id and c.validated_at is not null)
    ) + 1 into new.numero;
  end if;
  return new;
end;
$$;
revoke all on function public.seance_numero() from public, anon, authenticated;
create trigger seance_numero before insert or update of titre, student_id, subject_id on public.seances_cours for each row execute function public.seance_numero();
-- L'ordre physique des lignes ne garantit pas l'ordre des cours reçus.
do $$
declare r record;
begin
  for r in select id from public.seances_cours where titre is not null order by student_id, subject_id, jour, heure, id loop
    update public.seances_cours set titre = titre where id = r.id;
  end loop;
end;
$$;

-- 3. LEI Spécial. Prix d'une matière, pour toutes les classes : 350 FCFA la semaine, 1 000 FCFA le mois.
insert into public.special_formules (nom, duree_jours, seances, minutes, questions_jour, avantages)
select x.nom, x.duree, x.seances, 45, 3, 'Ton emploi du temps, tes cours du jour, les quiz et les examens blancs de la matière.'
from (values ('Spécial hebdomadaire', 7, 3), ('Spécial mensuel', 30, 12)) x(nom, duree, seances)
where not exists (select 1 from public.special_formules f where f.nom = x.nom);
insert into public.special_tarifs (formule_id, parcours, prix_xof)
select f.id, 'scolaire', x.prix from (values ('Spécial hebdomadaire', 350), ('Spécial mensuel', 1000)) x(nom, prix)
  join public.special_formules f on f.nom = x.nom
where not exists (select 1 from public.special_tarifs t where t.formule_id = f.id and t.parcours = 'scolaire'
  and t.level_id is null and t.concours_id is null and t.specialite_id is null and t.subject_id is null);

-- Aperçu avant inscription, même si les ventes sont fermées. Aucun paiement n'est ouvert par cette fonction.
create function public.special_tarifs_classe_apercu()
returns jsonb
language sql stable security definer set search_path = '' as $$
  -- Un seul résultat JSON évite la limite de lignes de l'API pour toutes les classes.
  select coalesce(jsonb_agg(jsonb_build_object('level_id', ls.level_id, 'subject_id', ls.subject_id,
    'formule_id', f.id, 'formule', f.nom, 'duree_jours', f.duree_jours, 'prix_xof', t.prix_xof)
    order by ls.level_id, f.duree_jours, f.id, ls.subject_id), '[]'::jsonb)
  from public.level_subjects ls join public.levels l on l.id = ls.level_id and l.is_open
  cross join public.special_formules f
  cross join lateral (
    select x.prix_xof from public.special_tarifs x
    where x.formule_id = f.id and x.parcours = 'scolaire' and x.concours_id is null and x.specialite_id is null
      and (x.subject_id is null or x.subject_id = ls.subject_id) and (x.level_id is null or x.level_id = ls.level_id)
    order by (x.level_id is not null) desc, (x.subject_id is not null) desc limit 1
  ) t
  where f.active;
$$;
revoke all on function public.special_tarifs_classe_apercu() from public, anon, authenticated;
grant execute on function public.special_tarifs_classe_apercu() to service_role;
notify pgrst, 'reload schema';

commit;
