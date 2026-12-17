begin;
set local lock_timeout = '5s';

-- Les anciens codes courts doivent être renouvelés depuis l’espace élève.
alter table public.profiles alter column family_code type text;
create or replace function public.famille_lier_par_code(
  p_parent uuid,
  p_code text,
  p_max_rates_parent integer,
  p_max_rates_total integer
)
returns table (statut text, nom_eleve text, essais_restants integer)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
set lock_timeout = '5s'
as $$
declare
  v_rates_parent integer;
  v_rates_total integer;
  v_nom text;
begin
  if p_code is null or p_max_rates_parent is null or p_max_rates_total is null then
    raise exception 'PARAMETRES_INVALIDES';
  end if;

  if p_code !~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$' then
    raise exception 'CODE_INVALIDE';
  end if;

  perform 1 from public.profiles
  where id = p_parent and role::text = 'parent'
  for no key update;
  if not found then
    return query select 'parent_invalide'::text, null::text, 0;
    return;
  end if;

  if public.famille_capacite_restante(p_parent) <= 0 then
    return query select 'capacite'::text, null::text, 0;
    return;
  end if;

  -- Le plafond global concerne tous les parents : un seul essai Ã  la fois sur le site.
  perform pg_advisory_xact_lock(hashtextextended('lei:code_famille', 0));

  select count(*) filter (where a.parent_id = p_parent), count(*)
  into v_rates_parent, v_rates_total
  from public.family_link_attempts a
  where not a.success and a.created_at >= now() - interval '1 hour';

  if v_rates_parent >= p_max_rates_parent then
    return query select 'trop_essais'::text, null::text, 0;
    return;
  end if;
  if v_rates_total >= p_max_rates_total then
    return query select 'limite_globale'::text, null::text, 0;
    return;
  end if;

  -- Â« parent_id is null Â» est revÃ©rifiÃ© aprÃ¨s l'attente Ã©ventuelle du verrou :
  -- deux parents ne peuvent pas lier le mÃªme Ã©lÃ¨ve.
  update public.profiles e
  set parent_id = p_parent
  where e.family_code = p_code and e.role::text = 'student' and e.parent_id is null
    -- Code en double (ne devrait pas arriver) : ne lier personne plutÃ´t que plusieurs Ã©lÃ¨ves.
    and not exists (
      select 1 from public.profiles d
      where d.family_code = p_code and d.role::text = 'student' and d.parent_id is null and d.id <> e.id
    )
  returning e.full_name into v_nom;

  if not found then
    insert into public.family_link_attempts (parent_id, success) values (p_parent, false);
    return query select 'introuvable'::text, null::text, greatest(0, p_max_rates_parent - v_rates_parent - 1);
    return;
  end if;

  insert into public.family_link_attempts (parent_id, success) values (p_parent, true);
  return query select 'ok'::text, v_nom, 0;
end;
$$;

revoke all on function public.famille_lier_par_code(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.famille_lier_par_code(uuid, text, integer, integer) to service_role;

commit;
