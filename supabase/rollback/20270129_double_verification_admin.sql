-- Retour en arrière de 20270129_double_verification_admin.sql : la base ne demande plus le code.
create or replace function public.admin_code_donne()
returns boolean language sql stable security definer set search_path = '' as $$ select true; $$;
