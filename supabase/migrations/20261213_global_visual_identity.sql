-- Thèmes globaux et citations administrables.
-- À appliquer après 20261212_platform_admin_and_site_settings.sql.

alter table public.site_public_config
  add column if not exists active_theme text not null default 'ivoire-emeraude'
    check (active_theme in ('noir-or', 'ivoire-emeraude', 'encre-terre')),
  add column if not exists secondary_color_override text
    check (secondary_color_override is null or secondary_color_override ~ '^#[0-9A-Fa-f]{6}$');

-- Préserve une couleur déjà personnalisée dans l’ancienne version.
update public.site_public_config
set secondary_color_override = secondary_color
where secondary_color <> '#20B486'
  and secondary_color_override is null;

create table if not exists public.site_citations (
  id uuid primary key default gen_random_uuid(),
  citation text not null check (char_length(btrim(citation)) between 1 and 350),
  attribution text check (attribution is null or char_length(attribution) <= 120),
  is_active boolean not null default false,
  display_order integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.site_citations enable row level security;
revoke all on table public.site_citations from public, anon, authenticated, service_role;
grant select on table public.site_citations to anon, authenticated, service_role;

drop policy if exists site_citations_public_read on public.site_citations;
create policy site_citations_public_read
  on public.site_citations for select to anon, authenticated
  using (is_active);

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
  if p_theme is null or p_theme not in ('noir-or', 'ivoire-emeraude', 'encre-terre') then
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
      secondary_color_override = upper(p_color),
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

create or replace function public.reset_site_secondary_color()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if not public.is_primary_admin() then
    raise exception 'Seul l’administrateur principal peut réinitialiser la couleur complémentaire.';
  end if;

  update public.site_public_config
  set secondary_color = '#20B486',
      secondary_color_override = null,
      updated_by = auth.uid(),
      updated_at = now()
  where id = 1;

  if not found then
    raise exception 'Configuration du site introuvable.';
  end if;

  insert into public.admin_audit_logs
    (actor_id, action, resource_type, resource_id, result, details)
  values
    (auth.uid(), 'site.secondary_color.reset', 'site_public_config', '1', 'success', '{}'::jsonb);
end;
$$;

create or replace function public.save_site_citation(
  p_id uuid,
  p_citation text,
  p_attribution text,
  p_is_active boolean,
  p_display_order integer
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_id uuid;
  v_citation text := btrim(coalesce(p_citation, ''));
  v_attribution text := nullif(btrim(coalesce(p_attribution, '')), '');
begin
  if not public.is_primary_admin() then
    raise exception 'Seul l’administrateur principal peut gérer les citations.';
  end if;
  if char_length(v_citation) not between 1 and 350 then
    raise exception 'La citation doit contenir entre 1 et 350 caractères.';
  end if;
  if v_attribution is not null and char_length(v_attribution) > 120 then
    raise exception 'La source ne doit pas dépasser 120 caractères.';
  end if;
  if p_display_order is null or p_display_order not between -1000000 and 1000000 then
    raise exception 'Ordre d’affichage invalide.';
  end if;

  if p_id is null then
    insert into public.site_citations
      (citation, attribution, is_active, display_order, created_by)
    values
      (v_citation, v_attribution, coalesce(p_is_active, false), p_display_order, auth.uid())
    returning id into v_id;
  else
    update public.site_citations
    set citation = v_citation,
        attribution = v_attribution,
        is_active = coalesce(p_is_active, false),
        display_order = p_display_order,
        updated_at = now()
    where id = p_id
    returning id into v_id;

    if not found then
      raise exception 'Citation introuvable.';
    end if;
  end if;

  insert into public.admin_audit_logs
    (actor_id, action, resource_type, resource_id, result, details)
  values
    (auth.uid(), case when p_id is null then 'site.citation.created' else 'site.citation.updated' end,
     'site_citations', v_id::text, 'success',
     jsonb_build_object('is_active', coalesce(p_is_active, false)));

  return v_id;
end;
$$;

create or replace function public.delete_site_citation(p_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if not public.is_primary_admin() then
    raise exception 'Seul l’administrateur principal peut supprimer une citation.';
  end if;
  if p_id is null then
    raise exception 'Citation invalide.';
  end if;

  delete from public.site_citations where id = p_id;
  if not found then
    raise exception 'Citation introuvable.';
  end if;

  insert into public.admin_audit_logs
    (actor_id, action, resource_type, resource_id, result, details)
  values
    (auth.uid(), 'site.citation.deleted', 'site_citations', p_id::text, 'success', '{}'::jsonb);
end;
$$;

revoke all on function public.set_site_theme(text) from public, anon, service_role;
grant execute on function public.set_site_theme(text) to authenticated;
revoke all on function public.set_site_secondary_color(text) from public, anon, service_role;
grant execute on function public.set_site_secondary_color(text) to authenticated;
revoke all on function public.reset_site_secondary_color() from public, anon, service_role;
grant execute on function public.reset_site_secondary_color() to authenticated;
revoke all on function public.save_site_citation(uuid, text, text, boolean, integer) from public, anon, service_role;
grant execute on function public.save_site_citation(uuid, text, text, boolean, integer) to authenticated;
revoke all on function public.delete_site_citation(uuid) from public, anon, service_role;
grant execute on function public.delete_site_citation(uuid) to authenticated;

notify pgrst, 'reload schema';
