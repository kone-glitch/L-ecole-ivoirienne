-- À activer comme Custom Access Token Hook dans Supabase Auth après migration.
-- Les comptes non administrateurs conservent leurs méthodes de connexion.
begin;
set local lock_timeout = '5s';

create or replace function public.admin_auth_token_hook(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_methode text := event->>'authentication_method';
  v_admin boolean;
  v_mot_de_passe boolean := coalesce(
    (event->'claims'->'amr') @> '[{"method":"password"}]'::jsonb
    and not ((event->'claims'->'amr') @> '[{"method":"recovery"}]'::jsonb
      or (event->'claims'->'amr') @> '[{"method":"otp"}]'::jsonb
      or (event->'claims'->'amr') @> '[{"method":"magiclink"}]'::jsonb
      or (event->'claims'->'amr') @> '[{"method":"anonymous"}]'::jsonb), false);
begin
  select exists (
    select 1 from public.profiles p
    where p.id = (event->>'user_id')::uuid and p.role::text = 'admin'
  ) into v_admin;

  if not v_admin or v_methode = 'password'
    or (v_methode in ('totp', 'token_refresh') and v_mot_de_passe)
  then
    return event;
  end if;

  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403, 'message', 'Connexion administrateur non autorisée.'));
end;
$$;

revoke all on function public.admin_auth_token_hook(jsonb) from public, anon, authenticated;
grant execute on function public.admin_auth_token_hook(jsonb) to supabase_auth_admin;
commit;
