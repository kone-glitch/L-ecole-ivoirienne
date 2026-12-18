-- On recueille uniquement la date manquante du compte élève connecté.
-- Cela n'accorde aucun droit et ne vaut pas vérification d'âge.
begin;
create function public.eleve_renseigner_date_naissance(p_date date)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid := auth.uid();
  v_jour date := (statement_timestamp() at time zone 'UTC')::date;
begin
  if v_id is null then return 'refus'; end if;
  if p_date is null or not isfinite(p_date) or p_date < date '1900-01-01' or p_date > v_jour
    then return 'date'; end if;
  if extract(year from age(v_jour,p_date)) not between 4 and 120 then return 'date'; end if;

  update public.profiles
  set birth_date = p_date, adult_verified_at = null
  where id = v_id and role::text = 'student' and birth_date is null;
  if found then return 'enregistree'; end if;
  if exists (select 1 from public.profiles where id = v_id and role::text = 'student' and birth_date is not null)
    then return 'deja'; end if;
  return 'refus';
end;
$$;
revoke all on function public.eleve_renseigner_date_naissance(date) from public, anon, authenticated, service_role;
grant execute on function public.eleve_renseigner_date_naissance(date) to authenticated;
commit;
