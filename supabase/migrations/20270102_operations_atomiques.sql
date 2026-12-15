-- Opérations atomiques : code famille, nombre d'enfants, avis du site, petits mots du tuteur.
-- Chaque contrôle de limite et l'écriture qui en dépend se font dans une même transaction, sous verrou.
-- Aucune donnée existante n'est modifiée ; les limites restent celles du code appelant.
-- À appliquer AVANT de déployer le code qui appelle ces fonctions.
-- Ne dépend pas de 20270101_lei_intelligence_fondation.sql.

begin;

do $$
begin
  if to_regclass('public.family_link_attempts') is null then
    raise exception 'Table family_link_attempts absente : appliquer d''abord 20261231_securite_avis_code_famille.sql.';
  end if;
  if not exists (
    select 1 from pg_attribute
    where attrelid = to_regclass('public.site_reviews') and attname = 'sender_hash' and not attisdropped
  ) then
    raise exception 'Table site_reviews incomplète : appliquer d''abord 20261231b_site_reviews_production.sql.';
  end if;
end;
$$;

-- 1. Capacité de la famille : meilleure offre active du parent ou de l'un de ses enfants.
create or replace function public.famille_capacite_restante(p_parent uuid)
returns integer
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  with offre as (
    select coalesce(max(case s.tier::text when 'premium' then 2 when 'standard' then 1 else 0 end), 0) as rang
    from public.subscriptions s
    where s.status::text = 'active'
      and s.starts_at <= now()
      and s.ends_at > now()
      and (
        s.parent_id = p_parent
        or s.parent_id in (
          select e.id from public.profiles e
          where e.parent_id = p_parent and e.role::text = 'student'
        )
      )
  )
  select (
    coalesce(
      (select l.max_children from public.tier_limits l
       where l.tier::text = (array['gratuit', 'standard', 'premium'])[offre.rang + 1]),
      1
    )
    - (select count(*) from public.profiles e where e.parent_id = p_parent)
  )::integer
  from offre;
$$;

-- 2. Création du profil d'un enfant. Le compte Auth est créé avant par le serveur, qui le supprime
--    si la réponse n'est pas 'ok'.
create or replace function public.famille_ajouter_enfant(
  p_parent uuid,
  p_student uuid,
  p_full_name text,
  p_username text,
  p_level integer
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
set lock_timeout = '5s'
as $$
begin
  -- Verrou sur la ligne du parent : les ajouts d'une même famille passent un par un.
  perform 1 from public.profiles
  where id = p_parent and role::text = 'parent'
  for no key update;
  if not found then
    return 'parent_invalide';
  end if;

  if public.famille_capacite_restante(p_parent) <= 0 then
    return 'capacite';
  end if;

  insert into public.profiles (id, role, full_name, username, parent_id, level_id)
  values (p_student, 'student', p_full_name, p_username, p_parent, p_level);
  return 'ok';
end;
$$;

-- 3. Liaison par code famille : capacité, limite d'essais, liaison et enregistrement de l'essai.
create or replace function public.famille_lier_par_code(
  p_parent uuid,
  p_code text,
  p_max_rates_parent integer,
  p_max_rates_total integer
)
returns table (statut text, nom_eleve text, essais_restants integer)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
set lock_timeout = '5s'
as $$
declare
  v_rates_parent integer;
  v_rates_total integer;
  v_nom text;
begin
  if p_code is null or p_max_rates_parent is null or p_max_rates_total is null then
    raise exception 'PARAMETRES_INVALIDES';
  end if;

  perform 1 from public.profiles
  where id = p_parent and role::text = 'parent'
  for no key update;
  if not found then
    return query select 'parent_invalide'::text, null::text, 0;
    return;
  end if;

  if public.famille_capacite_restante(p_parent) <= 0 then
    return query select 'capacite'::text, null::text, 0;
    return;
  end if;

  -- Le plafond global concerne tous les parents : un seul essai à la fois sur le site.
  perform pg_advisory_xact_lock(hashtextextended('lei:code_famille', 0));

  select count(*) filter (where a.parent_id = p_parent), count(*)
  into v_rates_parent, v_rates_total
  from public.family_link_attempts a
  where not a.success and a.created_at >= now() - interval '1 hour';

  if v_rates_parent >= p_max_rates_parent then
    return query select 'trop_essais'::text, null::text, 0;
    return;
  end if;
  if v_rates_total >= p_max_rates_total then
    return query select 'limite_globale'::text, null::text, 0;
    return;
  end if;

  -- « parent_id is null » est revérifié après l'attente éventuelle du verrou :
  -- deux parents ne peuvent pas lier le même élève.
  update public.profiles e
  set parent_id = p_parent
  where e.family_code = p_code and e.role::text = 'student' and e.parent_id is null
    -- Code en double (ne devrait pas arriver) : ne lier personne plutôt que plusieurs élèves.
    and not exists (
      select 1 from public.profiles d
      where d.family_code = p_code and d.role::text = 'student' and d.parent_id is null and d.id <> e.id
    )
  returning e.full_name into v_nom;

  if not found then
    insert into public.family_link_attempts (parent_id, success) values (p_parent, false);
    return query select 'introuvable'::text, null::text, greatest(0, p_max_rates_parent - v_rates_parent - 1);
    return;
  end if;

  insert into public.family_link_attempts (parent_id, success) values (p_parent, true);
  return query select 'ok'::text, v_nom, 0;
end;
$$;

-- 4. Avis du site : comptage et enregistrement ensemble.
create or replace function public.enregistrer_avis(
  p_rating integer,
  p_message text,
  p_display_name text,
  p_email text,
  p_sender_hash text,
  p_max_expediteur integer,
  p_max_global integer
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
set lock_timeout = '5s'
as $$
declare
  v_expediteur integer;
  v_total integer;
begin
  if p_sender_hash is null or p_max_expediteur is null or p_max_global is null then
    raise exception 'PARAMETRES_INVALIDES';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('lei:avis', 0));

  select count(*) filter (where r.sender_hash = p_sender_hash), count(*)
  into v_expediteur, v_total
  from public.site_reviews r
  where r.created_at >= now() - interval '1 hour';

  if v_expediteur >= p_max_expediteur or v_total >= p_max_global then
    return 'limite';
  end if;

  insert into public.site_reviews (rating, message, display_name, email, status, sender_hash)
  values (p_rating, p_message, p_display_name, p_email, 'new', p_sender_hash);
  return 'ok';
end;
$$;

-- 5. Petits mots gratuits du tuteur : un compteur par élève, remis à zéro chaque jour (UTC, comme avant).
create table if not exists public.tutor_petits_mots (
  student_id uuid primary key references public.profiles (id) on delete cascade,
  jour date not null,
  utilises integer not null check (utilises >= 0)
);
alter table public.tutor_petits_mots enable row level security;
revoke all on table public.tutor_petits_mots from public, anon, authenticated, service_role;
grant select on table public.tutor_petits_mots to service_role;

-- Réserve un petit mot gratuit ; false si la limite du jour est atteinte.
create or replace function public.reserver_petit_mot(p_student uuid, p_max integer)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
set lock_timeout = '5s'
as $$
begin
  if p_max is null or p_max < 1 then
    return false;
  end if;

  insert into public.tutor_petits_mots as t (student_id, jour, utilises)
  values (p_student, (now() at time zone 'utc')::date, 1)
  on conflict (student_id) do update
    set jour = excluded.jour,
        utilises = case when t.jour = excluded.jour then t.utilises + 1 else 1 end
    where t.jour < excluded.jour
       or (t.jour = excluded.jour and t.utilises < p_max);
  return found;
end;
$$;

-- Rend la réservation quand le message n'a finalement pas pu être enregistré.
create or replace function public.liberer_petit_mot(p_student uuid)
returns void
language sql
security definer
set search_path = pg_catalog, public, pg_temp
set lock_timeout = '5s'
as $$
  update public.tutor_petits_mots
  set utilises = utilises - 1
  where student_id = p_student
    and jour = (now() at time zone 'utc')::date
    and utilises > 0;
$$;

-- 6. Exécution réservée au serveur.
revoke all on function public.famille_capacite_restante(uuid) from public, anon, authenticated;
revoke all on function public.famille_ajouter_enfant(uuid, uuid, text, text, integer) from public, anon, authenticated;
revoke all on function public.famille_lier_par_code(uuid, text, integer, integer) from public, anon, authenticated;
revoke all on function public.enregistrer_avis(integer, text, text, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.reserver_petit_mot(uuid, integer) from public, anon, authenticated;
revoke all on function public.liberer_petit_mot(uuid) from public, anon, authenticated;

grant execute on function public.famille_capacite_restante(uuid) to service_role;
grant execute on function public.famille_ajouter_enfant(uuid, uuid, text, text, integer) to service_role;
grant execute on function public.famille_lier_par_code(uuid, text, integer, integer) to service_role;
grant execute on function public.enregistrer_avis(integer, text, text, text, text, integer, integer) to service_role;
grant execute on function public.reserver_petit_mot(uuid, integer) to service_role;
grant execute on function public.liberer_petit_mot(uuid) to service_role;

notify pgrst, 'reload schema';

commit;
