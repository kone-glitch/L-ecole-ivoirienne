-- Compteur de visiteurs maison.
-- Aucune donnée personnelle conservée : ni nom, ni adresse IP, ni cookie.
-- Le visiteur est une empreinte courte qui change chaque jour (hachage IP + navigateur + jour + secret serveur),
-- ce qui permet de compter les visiteurs uniques d'une journée sans pouvoir les suivre d'un jour à l'autre.

create table if not exists public.site_visits (
  id bigint generated always as identity primary key,
  visited_at timestamptz not null default now(),
  visitor text not null check (length(visitor) between 8 and 64),
  path text not null check (length(path) between 1 and 200),
  source text not null default 'direct' check (length(source) between 1 and 100),
  device text not null default 'ordinateur' check (device in ('mobile', 'ordinateur'))
);
create index if not exists site_visits_visited_at_idx on public.site_visits (visited_at);

alter table public.site_visits enable row level security;
revoke all on public.site_visits from anon, authenticated;
grant select, insert, delete on public.site_visits to service_role;
grant usage, select on sequence public.site_visits_id_seq to service_role;

-- Statistiques pour le tableau de bord (service_role uniquement).
-- Supprime au passage les visites de plus de 400 jours pour rester dans l'offre gratuite.
create or replace function public.site_visits_stats()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_jour date := (now() at time zone 'UTC')::date;
  v_result jsonb;
begin
  delete from public.site_visits where visited_at < now() - interval '400 days';

  with v as (
    select (visited_at at time zone 'UTC')::date as jour, visitor, path, source, device
    from public.site_visits
    where visited_at >= (v_jour - 29)::timestamp at time zone 'UTC'
  ),
  -- Un visiteur unique = une empreinte sur une journée
  par_jour as (
    select d::date as jour,
           (select count(distinct visitor) from v where v.jour = d::date) as visiteurs,
           (select count(*) from v where v.jour = d::date) as pages
    from generate_series(v_jour - 13, v_jour, interval '1 day') d
  )
  select jsonb_build_object(
    'aujourdhui', (select count(distinct visitor) from v where jour = v_jour),
    'pages_aujourdhui', (select count(*) from v where jour = v_jour),
    'visiteurs_7j', (select count(distinct (jour, visitor)) from v where jour > v_jour - 7),
    'visiteurs_30j', (select count(distinct (jour, visitor)) from v),
    'pages_30j', (select count(*) from v),
    'mobile_30j', (select count(distinct (jour, visitor)) from v where device = 'mobile'),
    'par_jour', (select coalesce(jsonb_agg(jsonb_build_object('jour', jour, 'visiteurs', visiteurs, 'pages', pages) order by jour), '[]'::jsonb) from par_jour),
    'pages_top', (
      select coalesce(jsonb_agg(jsonb_build_object('path', path, 'visiteurs', n) order by n desc), '[]'::jsonb)
      from (select path, count(distinct (jour, visitor)) as n from v group by path order by n desc limit 8) t
    ),
    'sources_top', (
      select coalesce(jsonb_agg(jsonb_build_object('source', source, 'visiteurs', n) order by n desc), '[]'::jsonb)
      from (select source, count(distinct (jour, visitor)) as n from v group by source order by n desc limit 8) t
    )
  ) into v_result;

  return v_result;
end;
$function$;
revoke all on function public.site_visits_stats() from public, anon, authenticated;
grant execute on function public.site_visits_stats() to service_role;
