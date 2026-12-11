-- L'École Ivoirienne: compte principal, administrateurs secondaires,
-- identité publique, textes d'accueil et journal append-only.
-- Le compte principal est le seul compte admin existant confirmé par l'audit.

create table if not exists public.platform_admin_control (
  singleton boolean primary key default true check (singleton),
  primary_admin_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

alter table public.platform_admin_control enable row level security;
revoke all on table public.platform_admin_control from anon, authenticated, service_role;
grant select on table public.platform_admin_control to service_role;

do $$
declare
  v_principal constant uuid := '35323563-a836-401b-acd8-23a39e767469';
  v_existing uuid;
begin
  if not exists (select 1 from auth.users where id = v_principal) then
    raise exception 'Le compte principal indiqué est introuvable dans auth.users.';
  end if;

  if not exists (
    select 1 from public.profiles where id = v_principal and role::text = 'admin'
  ) then
    raise exception 'Le compte principal doit déjà avoir le rôle admin dans profiles.';
  end if;

  if exists (
    select 1 from public.profiles
    where role::text = 'admin' and id <> v_principal
  ) then
    raise exception 'Un ou plusieurs autres profils admin existent. Examine-les avant d''attribuer les accès secondaires.';
  end if;

  select primary_admin_id into v_existing
  from public.platform_admin_control where singleton = true;

  if v_existing is not null and v_existing <> v_principal then
    raise exception 'Un autre administrateur principal est déjà configuré. Aucun remplacement automatique effectué.';
  end if;

  insert into public.platform_admin_control (singleton, primary_admin_id)
  values (true, v_principal)
  on conflict (singleton) do nothing;
end;
$$;

create or replace function public.is_primary_admin()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select coalesce(
    auth.uid() = (select primary_admin_id from public.platform_admin_control where singleton = true),
    false
  );
$$;

create table if not exists public.admin_members (
  user_id uuid primary key references auth.users(id) on delete restrict,
  previous_role text not null check (previous_role in ('parent', 'student')),
  permissions text[] not null default '{}',
  active boolean not null default true,
  granted_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint admin_members_permissions_allowed check (
    permissions <@ array[
      'content:manage', 'knowledge:manage', 'conversations:read',
      'conversations:manage', 'users:read', 'users:manage',
      'families:read', 'stats:read', 'reviews:manage'
    ]::text[]
  )
);

alter table public.admin_members enable row level security;
revoke all on table public.admin_members from anon, authenticated;
grant select, insert, update, delete on table public.admin_members to service_role;

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  action text not null check (char_length(action) between 1 and 120),
  resource_type text not null check (char_length(resource_type) between 1 and 80),
  resource_id text,
  result text not null check (result in ('success', 'failure')),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

alter table public.admin_audit_logs enable row level security;
revoke all on table public.admin_audit_logs from anon, authenticated, service_role;
grant select, insert on table public.admin_audit_logs to service_role;

create or replace function public.prevent_admin_audit_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  raise exception 'Le journal administratif est en ajout seulement.';
end;
$$;

drop trigger if exists admin_audit_no_update_delete on public.admin_audit_logs;
create trigger admin_audit_no_update_delete
before update or delete on public.admin_audit_logs
for each row execute function public.prevent_admin_audit_mutation();

drop trigger if exists admin_audit_no_truncate on public.admin_audit_logs;
create trigger admin_audit_no_truncate
before truncate on public.admin_audit_logs
for each statement execute function public.prevent_admin_audit_mutation();

create table if not exists public.site_public_config (
  id smallint primary key default 1 check (id = 1),
  primary_color text not null default '#0B7A4B'
    check (primary_color = '#0B7A4B'),
  secondary_color text not null default '#20B486'
    check (secondary_color ~ '^#[0-9A-Fa-f]{6}$'),
  homepage_copy jsonb not null default '{}'::jsonb
    check (jsonb_typeof(homepage_copy) = 'object'),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.site_public_config (id, primary_color, secondary_color, homepage_copy)
values (
  1,
  '#0B7A4B',
  '#20B486',
  '{
    "heroTitle": "Préparer le BEPC ou le BAC avec un appui adapté au programme ivoirien",
    "heroSubtitle": "Pose tes questions au tuteur, révise avec les cours et les annales de ta classe. Depuis son espace, le parent suit le travail de son enfant.",
    "studentCta": "Créer un compte élève",
    "parentCta": "Créer un compte parent",
    "reassurance": "Cours, exercices et annales pour avancer à ton rythme.",
    "tutorTitle": "Un tuteur pour travailler les questions de cours",
    "tutorText": "Demande une explication et avance étape par étape, avec des exercices pour t’entraîner.",
    "coursesTitle": "Cours et annales classés par niveau",
    "coursesText": "Retrouve les ressources de 3e et de Terminale, rangées par matière et par niveau.",
    "familyTitle": "Un espace de suivi pour les parents",
    "familyText": "Consulte l’activité de ton enfant et gère son abonnement depuis l’espace parent.",
    "plansTitle": "Choisir une offre selon les besoins de l’élève",
    "plansText": "Compare les services et les tarifs affichés pour les offres actuellement disponibles.",
    "closingTitle": "Commencer à réviser",
    "closingText": "Crée un compte élève pour accéder au tuteur et aux ressources de ta classe.",
    "closingCta": "Créer un compte élève"
  }'::jsonb
)
on conflict (id) do nothing;

alter table public.site_public_config enable row level security;
revoke all on table public.site_public_config from public, anon, authenticated, service_role;
grant select on table public.site_public_config to anon, authenticated;
grant select on table public.site_public_config to service_role;

drop policy if exists site_public_config_read on public.site_public_config;
create policy site_public_config_read
  on public.site_public_config for select to anon, authenticated using (true);

drop policy if exists site_public_config_primary_update on public.site_public_config;

create or replace function public.set_site_secondary_color(p_color text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if not public.is_primary_admin() then
    raise exception 'Seul l’administrateur principal peut changer la couleur complémentaire.';
  end if;
  if p_color is null or p_color !~ '^#[0-9A-Fa-f]{6}$' then
    raise exception 'Couleur hexadécimale invalide.';
  end if;

  update public.site_public_config
  set secondary_color = upper(p_color),
      updated_by = auth.uid(),
      updated_at = now()
  where id = 1;

  if not found then
    raise exception 'Configuration du site introuvable.';
  end if;

  insert into public.admin_audit_logs
    (actor_id, action, resource_type, resource_id, result, details)
  values
    (auth.uid(), 'site.secondary_color.updated', 'site_public_config', '1', 'success',
     jsonb_build_object('secondary_color', upper(p_color)));
end;
$$;

revoke all on function public.set_site_secondary_color(text) from public, anon, service_role;
grant execute on function public.set_site_secondary_color(text) to authenticated;

create or replace function public.set_site_homepage_copy(p_copy jsonb)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if not public.is_primary_admin() then
    raise exception 'Seul l’administrateur principal peut changer les textes publics.';
  end if;
  if p_copy is null or jsonb_typeof(p_copy) <> 'object' then
    raise exception 'Le contenu des textes est invalide.';
  end if;

  update public.site_public_config
  set homepage_copy = p_copy,
      updated_by = auth.uid(),
      updated_at = now()
  where id = 1;

  if not found then
    raise exception 'Configuration du site introuvable.';
  end if;

  insert into public.admin_audit_logs
    (actor_id, action, resource_type, resource_id, result, details)
  values
    (auth.uid(), 'site.homepage_copy.updated', 'site_public_config', '1', 'success',
     jsonb_build_object('fields', (select jsonb_agg(key) from jsonb_each(p_copy))));
end;
$$;

revoke all on function public.set_site_homepage_copy(jsonb) from public, anon, service_role;
grant execute on function public.set_site_homepage_copy(jsonb) to authenticated;

create or replace function public.has_admin_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select public.is_primary_admin()
    or exists (
      select 1 from public.admin_members m
      where m.user_id = auth.uid()
        and m.active
        and p_permission = any(m.permissions)
    );
$$;

-- Les politiques admin_all_* restent valables pour l'administrateur principal.
-- Les secondaires passent par des routes serveur qui contrôlent chaque permission.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select coalesce(auth.role() = 'service_role', false) or public.is_primary_admin();
$$;

revoke all on function public.is_primary_admin() from public, anon;
grant execute on function public.is_primary_admin() to authenticated, service_role;
revoke all on function public.has_admin_permission(text) from public, anon;
grant execute on function public.has_admin_permission(text) to authenticated, service_role;
grant execute on function public.is_admin() to anon, authenticated, service_role;

create or replace function public.guard_profile_admin_role()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_principal uuid;
begin
  select primary_admin_id into v_principal
  from public.platform_admin_control where singleton = true;

  if tg_op = 'DELETE' then
    if old.id = v_principal then
      raise exception 'Le profil de l’administrateur principal ne peut pas être supprimé.';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.role::text = 'admin' and not public.is_primary_admin() then
      raise exception 'Seul l’administrateur principal peut attribuer le rôle admin.';
    end if;
    return new;
  end if;

  if old.id = v_principal and new.role::text <> 'admin' then
    raise exception 'Le rôle de l’administrateur principal ne peut pas être retiré.';
  end if;

  if new.role is distinct from old.role and not public.is_primary_admin() then
    raise exception 'Seul l’administrateur principal peut modifier un rôle.';
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_guard_admin_role on public.profiles;
create trigger profiles_guard_admin_role
before insert or update of role or delete on public.profiles
for each row execute function public.guard_profile_admin_role();

-- Le dépôt ne modifie les profils authentifiés que par les champs nom/téléphone.
-- Les créations de profils passent par le serveur avec service_role.
alter table public.profiles enable row level security;
revoke all privileges on table public.profiles from public, anon, authenticated;
revoke select (id, role, full_name, phone, level_id, parent_id, family_code, self_registered, created_at),
  insert (id, role, full_name, phone, level_id, parent_id, family_code, self_registered, created_at),
  update (id, role, full_name, phone, level_id, parent_id, family_code, self_registered, created_at),
  references (id, role, full_name, phone, level_id, parent_id, family_code, self_registered, created_at)
  on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (full_name, phone) on table public.profiles to authenticated;

create or replace function public.set_admin_membership(
  p_user_id uuid,
  p_permissions text[]
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_principal uuid;
  v_target_role text;
  v_previous_role text;
  v_role_type text;
  v_allowed constant text[] := array[
    'content:manage', 'knowledge:manage', 'conversations:read',
    'conversations:manage', 'users:read', 'users:manage',
    'families:read', 'stats:read', 'reviews:manage'
  ];
begin
  if not public.is_primary_admin() then
    raise exception 'Action réservée à l’administrateur principal.';
  end if;

  select primary_admin_id into v_principal
  from public.platform_admin_control where singleton = true;

  if p_user_id is null or p_user_id = v_principal then
    raise exception 'Le compte principal ne peut pas être géré comme un administrateur secondaire.';
  end if;

  select role::text into v_target_role
  from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'Compte introuvable dans profiles.';
  end if;

  if p_permissions is null or cardinality(p_permissions) = 0 then
    select previous_role into v_previous_role
    from public.admin_members where user_id = p_user_id for update;
    if not found then
      raise exception 'Ce compte ne possède pas de droits secondaires à retirer.';
    end if;

    select format_type(a.atttypid, a.atttypmod) into v_role_type
    from pg_attribute a
    where a.attrelid = 'public.profiles'::regclass
      and a.attname = 'role' and not a.attisdropped;

    execute format('update public.profiles set role = $1::%s where id = $2', v_role_type)
      using v_previous_role, p_user_id;
    delete from public.admin_members where user_id = p_user_id;
    insert into public.admin_audit_logs (actor_id, action, resource_type, resource_id, result, details)
      values (auth.uid(), 'admin.access.revoked', 'profile', p_user_id::text, 'success', '{}'::jsonb);
    return;
  end if;

  if exists (select 1 from unnest(p_permissions) p where not (p = any(v_allowed))) then
    raise exception 'La liste contient une permission non autorisée.';
  end if;

  if v_target_role <> 'admin' then
    if v_target_role not in ('parent', 'student') then
      raise exception 'Le rôle actuel ne peut pas recevoir des droits secondaires.';
    end if;

    insert into public.admin_members (user_id, previous_role, permissions, active, granted_by)
    values (p_user_id, v_target_role, p_permissions, true, auth.uid())
    on conflict (user_id) do update
      set permissions = excluded.permissions,
          active = true,
          updated_at = now();
    update public.profiles set role = 'admin' where id = p_user_id;
  else
    if not exists (select 1 from public.admin_members where user_id = p_user_id) then
      raise exception 'Ce compte admin préexistant n’est pas enregistré comme compte secondaire.';
    end if;
    update public.admin_members
      set permissions = p_permissions, active = true, updated_at = now()
      where user_id = p_user_id;
  end if;

  insert into public.admin_audit_logs (actor_id, action, resource_type, resource_id, result, details)
    values (
      auth.uid(), 'admin.access.updated', 'profile', p_user_id::text,
      'success', jsonb_build_object('permissions', p_permissions)
    );
end;
$$;

revoke all on function public.set_admin_membership(uuid, text[]) from public, anon, service_role;
grant execute on function public.set_admin_membership(uuid, text[]) to authenticated;

revoke all on function public.prevent_admin_audit_mutation() from public, anon, authenticated, service_role;
revoke all on function public.guard_profile_admin_role() from public, anon, authenticated, service_role;

-- Ces opérations sont appelées par les routes serveur avec service_role après contrôle d'accès.
-- Elles ne doivent pas être invocables directement depuis le navigateur.
do $$
declare
  v_function record;
begin
  for v_function in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = any(array[
        'admin_site_review_stats', 'admin_db_size', 'admin_overview', 'admin_series',
        'admin_conversation_stats', 'admin_conversations_list', 'purge_old_conversations',
        'activate_subscription', 'fail_payment', 'consume_ai_question', 'refund_ai_question',
        'search_knowledge', 'search_course_passages', 'get_guidelines', 'record_visit'
      ])
  loop
    execute format(
      'revoke all on function %s from public, anon, authenticated',
      v_function.signature
    );
    execute format('grant execute on function %s to service_role', v_function.signature);
  end loop;
end;
$$;
