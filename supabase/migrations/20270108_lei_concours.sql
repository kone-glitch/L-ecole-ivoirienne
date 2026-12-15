-- LEI Concours, lot 1 : catalogue vérifié, parcours du candidat, tuteur attribué par le concours.
-- Nécessite 20270101. À appliquer AVANT de déployer le code qui lit ces tables.
-- N'ajoute aucun rôle, aucun tarif et ne modifie aucune table existante.
begin;

create table public.concours_reglages (
  singleton boolean primary key default true check (singleton),
  max_parcours smallint not null default 1 check (max_parcours between 1 and 10)
);
insert into public.concours_reglages default values;

create table public.concours (
  id integer generated always as identity primary key,
  slug text not null unique check (slug ~ '^[a-z][a-z0-9-]{1,59}$'),
  nom text not null check (char_length(nom) between 3 and 160),
  organisme text check (char_length(organisme) <= 200),
  agent_id text not null default 'victor' references public.ai_agents(id),
  niveau text check (niveau in ('bepc', 'bac', 'superieur')),
  conditions text check (char_length(conditions) <= 4000),
  diplomes text check (char_length(diplomes) <= 2000),
  epreuves text check (char_length(epreuves) <= 4000),
  documents text check (char_length(documents) <= 4000),
  programme_url text check (programme_url ~ '^https://'),
  source_url text check (source_url ~ '^https://'),
  verifie_le date,
  publie boolean not null default false,
  position smallint not null default 100,
  -- Aucune information officielle sans source ni date de vérification.
  constraint concours_source_obligatoire check (
    coalesce(niveau, conditions, diplomes, epreuves, documents, programme_url) is null
    or (source_url is not null and verifie_le is not null))
);

create table public.concours_sessions (
  id integer generated always as identity primary key,
  concours_id integer not null references public.concours(id) on delete cascade,
  libelle text not null check (char_length(libelle) between 2 and 80),
  statut text not null default 'a_confirmer' check (statut in ('ouvert', 'annonce', 'a_venir', 'cloture', 'a_confirmer')),
  debut date,
  fin date,
  frais_xof integer check (frais_xof >= 0),
  source_url text check (source_url ~ '^https://'),
  verifie_le date,
  unique (concours_id, libelle),
  check (fin is null or debut is null or fin >= debut),
  constraint session_source_obligatoire check (
    (statut = 'a_confirmer' and debut is null and fin is null and frais_xof is null)
    or (source_url is not null and verifie_le is not null))
);

create table public.concours_specialites (
  id integer generated always as identity primary key,
  concours_id integer not null references public.concours(id) on delete cascade,
  nom text not null check (char_length(nom) between 2 and 120),
  unique (concours_id, nom),
  unique (id, concours_id)
);

-- Le tuteur n'est pas enregistré ici : il dépend toujours du concours, donc personne ne peut le choisir.
create table public.parcours_concours (
  id bigint generated always as identity primary key,
  candidat_id uuid not null references public.profiles(id) on delete cascade,
  concours_id integer not null references public.concours(id),
  specialite_id integer,
  actif boolean not null default true,
  niveau_etudes text check (niveau_etudes in ('college', 'bepc', 'bac', 'superieur')),
  diplome text check (char_length(diplome) <= 120),
  difficultes text check (char_length(difficultes) <= 600),
  objectifs text check (char_length(objectifs) <= 600),
  jours smallint[] not null default '{}' check (jours <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[] and cardinality(jours) <= 7),
  moment text check (moment in ('matin', 'apres-midi', 'soir')),
  entretien_le timestamptz,
  cree_le timestamptz not null default now(),
  unique (candidat_id, concours_id),
  foreign key (specialite_id, concours_id) references public.concours_specialites (id, concours_id)
);

create function public.concours_verifier_agent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.ai_agents a
    where a.id = new.agent_id and a.department = 'concours' and a.for_students) then
    raise exception 'Agent non autorisé pour un concours.';
  end if;
  return new;
end;
$$;
create trigger concours_agent_autorise before insert or update of agent_id on public.concours
for each row execute function public.concours_verifier_agent();

-- Ajoute un parcours à un compte existant ou nouveau, sous verrou pour respecter la limite.
create function public.concours_rejoindre(p_candidat uuid, p_slug text)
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
  if (select count(*) from public.parcours_concours where candidat_id = p_candidat and actif)
    >= (select max_parcours from public.concours_reglages) then return 'limite'; end if;
  insert into public.parcours_concours (candidat_id, concours_id) values (p_candidat, v_concours)
  on conflict (candidat_id, concours_id) do update set actif = true;
  return 'ok';
end;
$$;

-- Noms et attributions seulement : dates, frais et conditions restent à vérifier sur les sources officielles.
insert into public.concours (slug, nom, agent_id, publie, position) values
  ('cafop', 'CAFOP : concours d’entrée', 'educa', true, 10),
  ('infas', 'INFAS : concours d’entrée', 'naya', true, 20),
  ('ena', 'ENA : concours d’entrée', 'auguste', true, 30),
  ('ens', 'ENS : concours d’entrée', 'sophia', true, 40),
  ('police-nationale', 'Police nationale', 'titan', true, 50),
  ('gendarmerie-nationale', 'Gendarmerie nationale', 'spartan', true, 60),
  ('fonction-publique', 'Fonction publique : concours administratifs', 'justin', true, 70);

alter table public.concours_reglages enable row level security;
alter table public.concours enable row level security;
alter table public.concours_sessions enable row level security;
alter table public.concours_specialites enable row level security;
alter table public.parcours_concours enable row level security;
revoke all on table public.concours_reglages, public.concours, public.concours_sessions, public.concours_specialites, public.parcours_concours
  from public, anon, authenticated, service_role;
grant select, insert, update on table public.concours to service_role;
grant select, insert, update, delete on table public.concours_sessions, public.concours_specialites to service_role;
grant select on table public.concours_reglages, public.parcours_concours to service_role;
grant update (max_parcours) on table public.concours_reglages to service_role;
grant update (specialite_id, actif, niveau_etudes, diplome, difficultes, objectifs, jours, moment, entretien_le)
  on table public.parcours_concours to service_role;
revoke all on function public.concours_verifier_agent() from public, anon, authenticated;
revoke all on function public.concours_rejoindre(uuid, text) from public, anon, authenticated;
grant execute on function public.concours_rejoindre(uuid, text) to service_role;

commit;
