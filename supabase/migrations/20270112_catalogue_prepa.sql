-- Catalogue LEI Prépa Concours : intitulés de préparation, domaines, disponibilité réelle, alertes et veille des sources.
-- Nécessite 20270108, 20270109 et 20270111. À appliquer AVANT le code.
-- Ne change aucun tarif, aucun abonnement, aucun parcours existant.
begin;

-- 1. Domaines, gérés par l'administration. L'icône vient d'une liste connue du site.
create table public.concours_categories (
  id integer generated always as identity primary key,
  nom text not null unique check (char_length(nom) between 3 and 60),
  icone text not null default 'general' check (icone in ('sante', 'enseignement', 'administration', 'securite', 'statistique',
    'ingenierie', 'agriculture', 'metiers', 'numerique', 'arts', 'justice', 'general')),
  position smallint not null default 100
);
alter table public.concours_categories enable row level security;
revoke all on table public.concours_categories from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.concours_categories to service_role;
insert into public.concours_categories (nom, icone, position) values
  ('Santé', 'sante', 10), ('Enseignement', 'enseignement', 20), ('Administration publique', 'administration', 30),
  ('Sécurité et défense', 'securite', 40), ('Statistique et économie', 'statistique', 50), ('Ingénierie et grandes écoles', 'ingenierie', 60),
  ('Agriculture et environnement', 'agriculture', 70), ('Formation professionnelle', 'metiers', 80), ('Numérique', 'numerique', 90),
  ('Arts et culture', 'arts', 100), ('Justice', 'justice', 110);

-- 2. La fiche garde l'intitulé officiel (nom) et reçoit l'intitulé commercial (nom_prepa).
alter table public.concours
  add column nom_prepa text check (char_length(nom_prepa) between 3 and 80),
  add column categorie_id integer references public.concours_categories(id) on delete set null,
  add column objectifs text check (char_length(objectifs) <= 2000),
  add column programme_valide_le timestamptz,
  add column programme_valide_par uuid references public.profiles(id) on delete set null,
  add column prepa_ouverte boolean not null default false, -- accord final de l'administrateur
  drop constraint concours_niveau_check,
  add constraint concours_niveau_check check (niveau in ('primaire', 'bepc', 'bac', 'superieur'));

-- Un programme modifié doit être validé de nouveau.
create function public.concours_programme_modifie()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.epreuves, new.programme_url) is distinct from (old.epreuves, old.programme_url) then
    new.programme_valide_le := null;
    new.programme_valide_par := null;
  end if;
  return new;
end;
$$;
revoke all on function public.concours_programme_modifie() from public, anon, authenticated;
create trigger concours_programme_modifie before update on public.concours
for each row execute function public.concours_programme_modifie();

-- 3. Disponibilité calculée à chaque lecture : une leçon retirée ou un tuteur arrêté reverrouille la préparation.
create function public.prepa_etats()
returns table (concours_id integer, controles jsonb, disponible boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, v.controles,
    c.prepa_ouverte and not exists (select 1 from jsonb_each_text(v.controles) e where e.value <> 'true')
  from public.concours c
    join public.ai_agents a on a.id = c.agent_id
    cross join lateral (select jsonb_build_object(
      'officiel', c.source_url is not null and c.verifie_le is not null and c.organisme is not null,
      'epreuves', c.epreuves is not null,
      'matieres', exists (select 1 from public.concours_matieres m where m.concours_id = c.id),
      'ressources', exists (select 1 from public.concours_matieres m where m.concours_id = c.id)
        and not exists (select 1 from public.concours_matieres m where m.concours_id = c.id
          and not exists (select 1 from public.ai_knowledge k
            where k.active and k.concours_id = c.id and k.subject_id = m.subject_id)),
      'programme', c.programme_valide_le is not null,
      -- VICTOR coordonne : il ne remplace pas un tuteur spécialisé.
      'tuteur', a.ready and a.enabled and a.id <> 'victor',
      'inscription', c.publie) controles) v;
$$;

create or replace function public.concours_rejoindre(p_candidat uuid, p_slug text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare v_concours integer;
begin
  perform 1 from public.profiles where id = p_candidat and role::text in ('student', 'parent') for no key update;
  if not found then return 'compte'; end if;
  select id into v_concours from public.concours where slug = p_slug and publie;
  if not found then return 'introuvable'; end if;
  if exists (select 1 from public.parcours_concours
    where candidat_id = p_candidat and concours_id = v_concours and actif) then return 'ok'; end if;
  if not exists (select 1 from public.prepa_etats() e where e.concours_id = v_concours and e.disponible) then return 'indisponible'; end if;
  if (select count(*) from public.parcours_concours where candidat_id = p_candidat and actif)
    >= (select max_parcours from public.concours_reglages) then return 'limite'; end if;
  insert into public.parcours_concours (candidat_id, concours_id) values (p_candidat, v_concours)
  on conflict (candidat_id, concours_id) do update set actif = true;
  delete from public.prepa_alertes where profil_id = p_candidat and concours_id = v_concours;
  return 'ok';
end;
$$;

-- Aucune matière de concours n'est vendable tant que sa préparation est verrouillée (catalogue, devis et commande).
create or replace function public.special_matieres(p_user uuid, p_parcours text, p_concours integer)
returns setof integer
language sql
stable
security definer
set search_path = ''
as $$
  select ls.subject_id from public.profiles p
    join public.levels l on l.id = p.level_id and l.is_open
    join public.level_subjects ls on ls.level_id = l.id
  where p_parcours = 'scolaire' and p.id = p_user and p.role::text = 'student'
  union
  select m.subject_id from public.parcours_concours pc
    join public.concours c on c.id = pc.concours_id and c.publie
    join public.concours_matieres m on m.concours_id = pc.concours_id
      and (m.specialite_id is null or m.specialite_id = pc.specialite_id)
  where p_parcours = 'concours' and pc.candidat_id = p_user and pc.concours_id = p_concours and pc.actif
    and exists (select 1 from public.prepa_etats() e where e.concours_id = pc.concours_id and e.disponible);
$$;

-- 4. Alerte demandée par la personne elle-même, affichée dans son espace. Aucun message n'est envoyé.
create table public.prepa_alertes (
  profil_id uuid not null references public.profiles(id) on delete cascade,
  concours_id integer not null references public.concours(id) on delete cascade,
  cree_le timestamptz not null default now(),
  primary key (profil_id, concours_id)
);

-- 5. Veille de MERCURY : lignes utiles de la page officielle et nouveautés à relire. Elle ne modifie jamais une fiche.
create table public.concours_veille (
  concours_id integer primary key references public.concours(id) on delete cascade,
  source_url text not null,
  controle_le timestamptz not null default now(),
  etat text not null check (etat in ('premiere', 'inchange', 'change', 'injoignable')),
  lignes text[] not null default '{}',
  nouvelles text[] not null default '{}'
);
alter table public.prepa_alertes enable row level security;
alter table public.concours_veille enable row level security;
revoke all on table public.prepa_alertes, public.concours_veille from public, anon, authenticated, service_role;
grant select, insert, delete on table public.prepa_alertes to service_role;
grant select, insert, update on table public.concours_veille to service_role;
revoke all on function public.prepa_etats() from public, anon, authenticated;
grant execute on function public.prepa_etats() to service_role;

-- 6. Catalogue : pages officielles lues le 15 décembre 2026. Une fiche déjà sourcée par l'administration n'est jamais remplacée.
create temporary table fiche (
  slug text, prepa text, nom text, organisme text, cat text, agent text, publie boolean, position smallint, source text,
  niveau text, diplomes text, conditions text, epreuves text
) on commit drop;
insert into fiche values
  ('cafop', 'Prépa CAFOP', 'Concours direct régionalisé d’accès au cycle de formation des instituteurs adjoints dans les CAFOP',
    'Direction des Examens et Concours (DECO), ministère de l’Éducation nationale', 'enseignement', 'educa', true, 10,
    'https://epedago.men-deco.org/cafop-ia', 'bepc', 'BEPC ou diplôme académique équivalent. Les équivalences de l’enseignement technique et professionnel ne sont pas autorisées.',
    'Nationalité ivoirienne. Avoir entre 18 et 38 ans au 31 décembre 2026 (session 2027).', null),
  ('infas', 'Prépa INFAS', 'Concours d’entrée à l’INFAS', 'Institut National de Formation des Agents de Santé (INFAS)', 'sante', 'naya', true, 20,
    'https://infas.ci/fr', null, null, null, null),
  ('ena', 'Prépa ENA', 'Concours d’entrée à l’ENA', 'École Nationale d’Administration (ENA)', 'administration', 'auguste', true, 30,
    'https://ena.ci/?id=198&men=actualite', null, null, null,
    'Tests de présélection, épreuves écrites d’admissibilité, puis entretien oral devant le Grand Jury. Trois concours directs et trois concours professionnels donnent accès aux trois cycles.'),
  ('ens', 'Prépa ENS', 'Concours d’entrée à l’ENS d’Abidjan', 'École Normale Supérieure d’Abidjan (ENS)', 'enseignement', 'sophia', true, 40,
    'https://ens-abidjan.ci/concours-direct/', null, null, null, null),
  ('police-nationale', 'Prépa Police nationale', 'Concours de la Police nationale', null, 'securite', 'titan', true, 50, null, null, null, null, null),
  ('gendarmerie-nationale', 'Prépa Gendarmerie nationale', 'Concours d’entrée dans les écoles de gendarmerie', 'Ministère de la Défense, Gendarmerie nationale',
    'securite', 'spartan', true, 60, 'https://defense.gouv.ci/defense/ecoles_gendarmerie', 'bepc', 'BEPC, BAC ou diplôme reconnu équivalent.',
    'Nationalité ivoirienne. Avoir 18 ans au moins et 25 ans au plus au 31 décembre de l’année en cours. Mesurer au moins 1,68 m. Être célibataire. Jouir de ses droits civiques et être de bonne moralité.',
    'Présélection : épreuve de français (orthographe et grammaire). Visite médicale. Sélection : épreuves physiques et écrites.'),
  ('fonction-publique', 'Prépa Fonction publique', 'Concours administratifs de la Fonction publique', 'Ministère de la Fonction publique et de la Modernisation de l’Administration',
    'administration', 'justin', true, 70, 'https://fonctionpublique.gouv.ci/index.php/front-page/navigator/viewpage/_alaune/2571', null, null,
    'Session 2026 : âge limite de 42 ans pour les emplois de grade D1 à A3 et de 47 ans pour les emplois de grade A4. Chaque concours a son propre profil.', null),
  ('ensea', 'Prépa ENSEA', 'Concours d’entrée à l’ENSEA : Analyste statisticien et Ingénieur statisticien économiste',
    'École Nationale Supérieure de Statistique et d’Économie Appliquée (ENSEA)', 'statistique', 'victor', true, 80,
    'https://ensea.ed.ci/formation-initiale/comment-etre-admis/', 'bac',
    'Analyste statisticien : Terminale ou BAC C, D, E ou S. Ingénieur statisticien économiste : licence en économie ou en mathématiques, classes préparatoires de l’INP-HB ou diplôme ITS.', null, null),
  ('inp-hb', 'Prépa INP-HB', 'Concours d’entrée à l’INP-HB : BAC / BT', 'Institut National Polytechnique Félix Houphouët-Boigny (INP-HB)', 'ingenierie', 'victor', true, 90,
    'https://inphb.edu.ci/admission-bac/', 'bac', 'BAC ou BT de l’année en cours.',
    'Classes préparatoires : 22 ans au plus au 31 décembre. Cycle court de technicien supérieur : 24 ans au plus au 31 décembre.',
    'Étude du dossier, puis test écrit de 3 h 30 : culture générale, anglais et culture scientifique.'),
  ('inp-hb-ingenieur', 'Prépa INP-HB Ingénieur', 'Concours ingénieur de l’INP-HB : CAE, GIN, GCN, A2GP et ITA', 'Institut National Polytechnique Félix Houphouët-Boigny (INP-HB)',
    'ingenierie', 'victor', true, 100, 'https://inphb.edu.ci/admission-ingenieur/', 'superieur', null, null, null),
  ('empt', 'Prépa EMPT', 'Concours d’entrée à l’École Militaire Préparatoire Technique de Bingerville', 'Ministère de la Défense, EMPT de Bingerville', 'securite', 'victor', true, 110,
    'https://defense.gouv.ci/defense/ecoles_militaires', 'primaire', null, 'Filles et garçons en fin de cycle primaire, âgés de moins de 12 ans à la date du concours.', null),
  ('ensoa', 'Prépa ENSOA', 'Concours d’entrée à l’École Nationale des Sous-Officiers d’Active', 'Ministère de la Défense, ENSOA de Bouaké', 'securite', 'victor', true, 120,
    'https://defense.gouv.ci/defense/ecoles_militaires', null, null, 'Jeunes Ivoiriens, filles et garçons, dont l’âge varie entre 18 et 24 ans.', null),
  ('douanes', 'Prépa Douanes', 'Concours direct d’entrée à l’École Nationale des Douanes', 'Direction générale des Douanes', 'administration', 'victor', true, 130,
    'https://www.douanes.ci/info/condition-d-acces', 'bepc', 'BEPC ou diplôme équivalent.', 'Citoyens ivoiriens des deux sexes, de 18 à 40 ans.', null),
  ('eaux-et-forets', 'Prépa Eaux et Forêts', 'Concours d’entrée à l’École Nationale des Eaux et Forêts (ENEF)', 'Ministère des Eaux et Forêts', 'agriculture', 'victor', true, 140,
    'https://eauxetforets.gouv.ci/actualite/communique-du-ministere-des-eaux-et-forets-relatif-au-concours-dentree-lecole-nationale', null, null, null, null),
  ('infj', 'Prépa INFJ', 'Concours de l’Institut National de Formation Judiciaire', 'Institut National de Formation Judiciaire (INFJ)', 'justice', 'victor', true, 150,
    'https://infj.ci/concours.php', null, null, null, null),
  ('ipnetp', 'Prépa IPNETP', 'Concours d’entrée à l’IPNETP', 'Institut Pédagogique National de l’Enseignement Technique et Professionnel (IPNETP)', 'enseignement', 'victor', true, 160,
    'https://ipnetp.ci/2023/12/06/admissions/', null, null, null, null),
  ('etablissements-techniques', 'Prépa CAP, BT et BTS', 'Concours d’entrée dans les établissements publics de formation professionnelle', 'Ministère chargé de l’Enseignement technique et de la Formation professionnelle',
    'metiers', 'victor', true, 170, 'https://formation-professionnelle.gouv.ci/?page_id=79', null,
    'CAP : niveau 5e au moins. BT : niveau 3e au moins. BT Sciences médico-sociales : BEPC ou CAP Sanitaire et Social. BTS : BT ou BAC.',
    'Session 2025 : nationalité ivoirienne, avoir entre 15 et 27 ans au 31 décembre 2025.', null),
  ('esatic', 'Prépa ESATIC', 'Concours d’entrée à l’ESATIC', 'École Supérieure Africaine des Technologies de l’Information et de la Communication (ESATIC)', 'numerique', 'victor', true, 180,
    'https://concours.esatic.ci/', null, null, null, null),
  ('insaac', 'Prépa INSAAC', 'Concours d’entrée à l’INSAAC', 'Institut National Supérieur des Arts et de l’Action Culturelle (INSAAC)', 'arts', 'victor', true, 190,
    'https://concours.insaac.edu.ci/', null, null, null, null),
  -- À vérifier avant toute publication : aucune page officielle de concours trouvée à cette date.
  ('enca', 'Prépa ENCA (à vérifier)', 'ENCA : intitulé et établissement à vérifier', null, null, 'victor', false, 900, null, null, null, null, null),
  ('infs', 'Prépa INFS', 'INFS : concours à vérifier', null, null, 'victor', false, 910, null, null, null, null, null),
  ('injs', 'Prépa INJS', 'INJS : concours à vérifier', null, null, 'victor', false, 920, null, null, null, null, null),
  ('infpa', 'Prépa INFPA', 'INFPA : concours à vérifier', null, 'agriculture', 'victor', false, 930, null, null, null, null, null),
  ('arstm', 'Prépa ARSTM', 'ARSTM : concours à vérifier', null, null, 'victor', false, 940, null, null, null, null, null),
  ('istc', 'Prépa ISTC Polytechnique', 'ISTC Polytechnique : concours à vérifier', null, null, 'victor', false, 950, null, null, null, null, null);

insert into public.concours (slug, nom, agent_id, publie, position)
select slug, nom, agent, publie, position from fiche order by position
on conflict (slug) do nothing;
update public.concours c set nom_prepa = f.prepa,
  categorie_id = (select k.id from public.concours_categories k where k.icone = f.cat)
from fiche f where f.slug = c.slug;
update public.concours c set nom = f.nom, organisme = f.organisme, niveau = f.niveau, diplomes = f.diplomes, conditions = f.conditions,
  epreuves = f.epreuves, source_url = f.source, verifie_le = date '2026-12-15'
from fiche f where f.slug = c.slug and f.source is not null and c.source_url is null;

insert into public.concours_sessions (concours_id, libelle, statut, debut, fin, frais_xof, source_url, verifie_le)
select c.id, s.libelle, s.statut, s.debut, s.fin, s.frais, f.source, date '2026-12-15'
from (values
  ('cafop', 'Session 2027 : préinscriptions', 'ouvert', date '2026-12-14', date '2027-02-19', 10000),
  ('inp-hb', 'Session 2026 : préinscriptions', 'cloture', date '2026-07-02', date '2026-07-22', null),
  ('inp-hb-ingenieur', 'Session 2026 : préinscriptions', 'cloture', date '2026-02-23', date '2026-03-23', null),
  ('fonction-publique', 'Session 2026', 'cloture', date '2026-03-16', date '2026-04-30', null)) s(slug, libelle, statut, debut, fin, frais)
  join fiche f on f.slug = s.slug
  join public.concours c on c.slug = s.slug
on conflict (concours_id, libelle) do nothing;

commit;
