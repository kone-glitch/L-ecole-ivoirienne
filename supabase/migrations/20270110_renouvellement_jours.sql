-- Renouvellement : les jours restants du bénéficiaire s'ajoutent à la nouvelle durée.
-- Avant, la fin était cherchée sur le compte du payeur. Quand un parent payait pour son enfant,
-- l'abonnement en cours de l'enfant n'était pas trouvé et les jours restants étaient perdus.
-- Seule cette fonction change : ni données, ni prix, ni droits d'accès. Indépendant du code du site.
begin;

create or replace function public.activate_subscription(p_payment uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  pay public.payments%rowtype;
  pl public.plans%rowtype;
  v_beneficiaire uuid;
  v_famille uuid;
  debut timestamptz;
begin
  select * into pay from public.payments where id = p_payment for update;
  if not found then return 'introuvable'; end if;
  if pay.status = 'success' then return 'deja_active'; end if;

  select * into pl from public.plans where id = pay.plan_id;
  if not found then return 'offre_introuvable'; end if;

  -- Verrou : deux paiements confirmés en même temps se suivent au lieu de se superposer.
  v_beneficiaire := coalesce(pay.student_id, pay.parent_id);
  select p.parent_id into v_famille from public.profiles p where p.id = v_beneficiaire for no key update;

  -- Même offre en cours ou à venir, personnelle ou partagée par la famille : on prolonge à la suite.
  select greatest(now(), max(s.ends_at)) into debut
  from public.subscriptions s
  where s.tier = pl.tier and s.status = 'active' and s.ends_at > now()
    and (s.parent_id = v_beneficiaire or (s.parent_id = v_famille and s.student_id is null));

  insert into public.subscriptions (parent_id, plan_id, tier, status, starts_at, ends_at)
  values (pay.parent_id, pl.id, pl.tier, 'active', debut, debut + make_interval(days => pl.duration_days));

  update public.payments set status = 'success', paid_at = now() where id = pay.id;
  return 'active';
end;
$function$;

commit;
