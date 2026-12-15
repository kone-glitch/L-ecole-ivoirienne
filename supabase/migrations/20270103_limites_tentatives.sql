-- Limites d'essais : connexion, création de comptes, envois de liens et de codes.
-- Un compteur par clé et par période ; contrôle et incrément dans une seule instruction,
-- donc une rafale de demandes simultanées ne dépasse pas la limite.
-- Les clés sont des empreintes calculées par le serveur : ni email, ni téléphone, ni adresse IP en clair.
-- Aucune donnée existante n'est modifiée. Peut être appliquée avant ou après le code :
-- tant que la fonction manque, le site fonctionne comme avant, sans ces limites.

begin;

create table if not exists public.limites_tentatives (
  cle text primary key check (length(cle) between 16 and 128),
  expire_at timestamptz not null,
  utilises integer not null check (utilises >= 1)
);
create index if not exists limites_tentatives_expire_idx on public.limites_tentatives (expire_at);

alter table public.limites_tentatives enable row level security;
revoke all on table public.limites_tentatives from public, anon, authenticated, service_role;

-- true : l'essai est autorisé et compté ; false : limite atteinte pour la période en cours.
create or replace function public.consommer_tentative(p_cle text, p_max integer, p_secondes integer)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
set lock_timeout = '5s'
as $$
declare
  v_autorise boolean;
begin
  if p_cle is null or p_max is null or p_max < 1
    or p_secondes is null or p_secondes < 1 or p_secondes > 86400 then
    raise exception 'PARAMETRES_INVALIDES';
  end if;

  insert into public.limites_tentatives as t (cle, expire_at, utilises)
  values (p_cle, now() + make_interval(secs => p_secondes), 1)
  on conflict (cle) do update
    set expire_at = case when t.expire_at <= now() then excluded.expire_at else t.expire_at end,
        utilises = case when t.expire_at <= now() then 1 else t.utilises + 1 end
    where t.expire_at <= now() or t.utilises < p_max;
  v_autorise := found;

  -- Ménage par petits lots, sans attendre les lignes utilisées par une autre demande.
  delete from public.limites_tentatives
  where cle in (
    select l.cle from public.limites_tentatives l
    where l.expire_at < now() - interval '1 hour'
    order by l.expire_at
    limit 20
    for update skip locked
  );

  return v_autorise;
end;
$$;

-- Remet un compteur à zéro, après une connexion réussie.
create or replace function public.oublier_tentatives(p_cle text)
returns void
language sql
security definer
set search_path = pg_catalog, public, pg_temp
set lock_timeout = '5s'
as $$
  delete from public.limites_tentatives where cle = p_cle;
$$;

revoke all on function public.consommer_tentative(text, integer, integer) from public, anon, authenticated;
revoke all on function public.oublier_tentatives(text) from public, anon, authenticated;
grant execute on function public.consommer_tentative(text, integer, integer) to service_role;
grant execute on function public.oublier_tentatives(text) to service_role;

notify pgrst, 'reload schema';

commit;
