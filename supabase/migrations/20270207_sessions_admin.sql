-- Les sessions de récupération et OTP ne donnent pas accès aux fonctions administratives.
begin;
set local lock_timeout = '5s';

-- Conserve la règle de double vérification déjà utilisée par les administrateurs.
create or replace function public.admin_code_donne()
returns boolean language sql stable security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified');
$$;
revoke all on function public.admin_code_donne() from public, anon, authenticated;
grant execute on function public.admin_code_donne() to service_role;

create or replace function public.admin_session_mot_de_passe()
returns boolean language sql stable
set search_path = pg_catalog, auth
as $$
  select coalesce(auth.jwt()->'amr' @> '[{"method":"password"}]'::jsonb, false)
    and not coalesce(auth.jwt()->'amr' @> '[{"method":"recovery"}]'::jsonb
      or auth.jwt()->'amr' @> '[{"method":"otp"}]'::jsonb
      or auth.jwt()->'amr' @> '[{"method":"magiclink"}]'::jsonb
      or auth.jwt()->'amr' @> '[{"method":"anonymous"}]'::jsonb, false);
$$;
revoke all on function public.admin_session_mot_de_passe() from public, anon;
grant execute on function public.admin_session_mot_de_passe() to authenticated, service_role;

create or replace function public.is_primary_admin()
returns boolean language sql stable security definer
set search_path = pg_catalog, public, auth
as $$
  select public.admin_session_mot_de_passe() and public.admin_code_donne() and coalesce(
    auth.uid() = (select primary_admin_id from public.platform_admin_control where singleton = true), false);
$$;

create or replace function public.has_admin_permission(p_permission text)
returns boolean language sql stable security definer
set search_path = pg_catalog, public, auth
as $$
  select public.admin_session_mot_de_passe() and public.admin_code_donne() and (public.is_primary_admin() or exists (
    select 1 from public.admin_members m
    where m.user_id = auth.uid() and m.active and p_permission = any(m.permissions)
  ));
$$;
commit;
