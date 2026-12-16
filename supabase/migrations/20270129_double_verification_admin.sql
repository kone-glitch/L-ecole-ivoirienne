-- Double vérification : dès qu'un administrateur l'a activée, la base refuse aussi ses droits sans le code.
-- Sans double vérification activée, rien ne change. Aucune donnée n'est modifiée.
begin;

create function public.admin_code_donne()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified');
$$;
revoke all on function public.admin_code_donne() from public, anon, authenticated;
grant execute on function public.admin_code_donne() to service_role;

create or replace function public.is_primary_admin()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select coalesce(
    auth.uid() = (select primary_admin_id from public.platform_admin_control where singleton = true)
      and public.admin_code_donne(),
    false
  );
$$;

create or replace function public.has_admin_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select public.is_primary_admin()
    or (public.admin_code_donne() and exists (
      select 1 from public.admin_members m
      where m.user_id = auth.uid()
        and m.active
        and p_permission = any(m.permissions)
    ));
$$;

commit;
