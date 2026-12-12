-- Audit en lecture seule de la sécurité PostgreSQL/Supabase.
-- Exécuter dans SQL Editor de Supabase. Ce script ne modifie ni données ni droits.

-- 1) Tables publiques : RLS et privilèges accordés aux rôles exposés par l'API.
select
  n.nspname as schema_name,
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as force_rls,
  has_table_privilege('anon', c.oid, 'select') as anon_can_select,
  has_table_privilege('anon', c.oid, 'insert') as anon_can_insert,
  has_table_privilege('authenticated', c.oid, 'select') as authenticated_can_select,
  has_table_privilege('authenticated', c.oid, 'insert') as authenticated_can_insert,
  has_table_privilege('authenticated', c.oid, 'update') as authenticated_can_update,
  has_table_privilege('authenticated', c.oid, 'delete') as authenticated_can_delete
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind in ('r', 'p')
order by c.relname;

-- 2) Policies RLS actives : vérifier USING et WITH CHECK, table par table.
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname in ('public', 'storage')
order by schemaname, tablename, policyname;

-- 3) Fonctions SECURITY DEFINER : inspecter leur search_path et les rôles
-- auxquels l'exécution est autorisée.
select
  n.nspname as schema_name,
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as arguments,
  pg_get_userbyid(p.proowner) as owner_name,
  p.proconfig as function_settings,
  has_function_privilege('anon', p.oid, 'execute') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'execute') as authenticated_can_execute,
  has_function_privilege('service_role', p.oid, 'execute') as service_role_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'auth', 'storage')
  and p.prosecdef
order by n.nspname, p.proname;

-- 4) Le rôle public ne devrait pas pouvoir créer d'objets dans les schémas
-- utilisés par les fonctions SECURITY DEFINER.
select
  r.rolname as role_name,
  n.nspname as schema_name,
  has_schema_privilege(r.rolname, n.oid, 'create') as can_create_objects
from pg_roles r
cross join pg_namespace n
where r.rolname in ('anon', 'authenticated')
  and n.nspname in ('public', 'auth', 'storage')
order by r.rolname, n.nspname;

-- 5) Buckets Storage marqués publics. Vérifier qu'aucun document privé
-- (annales réservées, pièces jointes ou données d'élèves) ne s'y trouve.
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
order by name;
