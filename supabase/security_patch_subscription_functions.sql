-- Correctif ciblé des fonctions privilégiées d'abonnement.
-- À exécuter dans Supabase SQL Editor. Aucune donnée n'est modifiée.
-- L'accès anonyme est révoqué; un utilisateur connecté ne consulte que son compte.

create or replace function public.current_tier(p_user uuid)
returns public.access_tier
language sql
stable
security definer
set search_path = ''
as $function$
  select case
    when p_user is null then 'gratuit'::public.access_tier
    when coalesce(auth.role(), '') <> 'service_role'
      and p_user is distinct from auth.uid()
      then 'gratuit'::public.access_tier
    else coalesce(
      (
        select s.tier
        from public.subscriptions as s
        where s.parent_id in (
          p_user,
          (select p.parent_id from public.profiles as p where p.id = p_user)
        )
          and s.status = 'active'
          and s.starts_at <= now()
          and s.ends_at > now()
        order by s.tier desc
        limit 1
      ),
      'gratuit'::public.access_tier
    )
  end;
$function$;

revoke all on function public.current_tier(uuid) from public, anon;
grant execute on function public.current_tier(uuid) to authenticated, service_role;

create or replace function public.has_access(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select case
    when p_user is null then false
    when coalesce(auth.role(), '') <> 'service_role'
      and p_user is distinct from auth.uid()
      then false
    else exists (
      select 1
      from public.subscriptions as s
      where s.status = 'active'
        and s.starts_at <= now()
        and s.ends_at > now()
        and s.parent_id in (
          p_user,
          (select p.parent_id from public.profiles as p where p.id = p_user)
        )
    )
  end;
$function$;

revoke all on function public.has_access(uuid) from public, anon;
grant execute on function public.has_access(uuid) to authenticated, service_role;

-- Ce contrôle est utilisé par les politiques RLS : il révèle seulement si
-- l'appelant connecté est le parent de l'élève demandé.
create or replace function public.is_parent_of(p_student uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.profiles as p
    where p.id = p_student
      and p.parent_id = auth.uid()
  );
$function$;

-- Conserve la vérification de l'admin principal, avec un search_path explicite
-- vide; les rôles et permissions existants de ces fonctions sont conservés.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(auth.role() = 'service_role', false)
    or public.is_primary_admin();
$function$;
