-- Ajoute Bleu & Safran sans changer les thèmes déjà enregistrés.
-- À appliquer après 20261213_global_visual_identity.sql.

do $$
declare
  v_constraint text;
begin
  for v_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.site_public_config'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%active_theme%'
  loop
    execute format(
      'alter table public.site_public_config drop constraint %I',
      v_constraint
    );
  end loop;
end;
$$;

alter table public.site_public_config
  add constraint site_public_config_active_theme_check
  check (active_theme in ('noir-or', 'ivoire-emeraude', 'encre-terre', 'bleu-safran'));

create or replace function public.set_site_theme(p_theme text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if not public.is_primary_admin() then
    raise exception 'Seul l’administrateur principal peut changer le thème du site.';
  end if;
  if p_theme is null or p_theme not in ('noir-or', 'ivoire-emeraude', 'encre-terre', 'bleu-safran') then
    raise exception 'Thème inconnu.';
  end if;

  update public.site_public_config
  set active_theme = p_theme,
      updated_by = auth.uid(),
      updated_at = now()
  where id = 1;

  if not found then
    raise exception 'Configuration du site introuvable.';
  end if;

  insert into public.admin_audit_logs
    (actor_id, action, resource_type, resource_id, result, details)
  values
    (auth.uid(), 'site.theme.updated', 'site_public_config', '1', 'success',
     jsonb_build_object('theme', p_theme));
end;
$$;

-- CREATE OR REPLACE preserves the ACL established by migration 20261213:
-- authenticated can execute this RPC; public, anon and service_role cannot.

notify pgrst, 'reload schema';
