create or replace function public.is_admin_auth_email(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from auth.users as users
    join public.profiles as profiles on profiles.id = users.id
    where lower(users.email) = lower(btrim(p_email))
      and profiles.role = 'admin'
  );
$function$;

revoke all on function public.is_admin_auth_email(text) from public, anon, authenticated;
grant execute on function public.is_admin_auth_email(text) to service_role;
