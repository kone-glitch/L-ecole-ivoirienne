-- Grille scolaire uniquement : les autres parcours, remises et factures restent inchangés.
-- Appliquer après le déploiement du contrôle du montant affiché dans le récapitulatif.
begin;
set local lock_timeout = '4s';
set local statement_timeout = '20s';
lock table public.plans in share row exclusive mode;

create temporary table grille_scolaire_ronde (
  tier text not null, period text not null, jours integer not null,
  ancien integer not null, nouveau integer not null, primary key(tier,period)
) on commit drop;
insert into grille_scolaire_ronde values
 ('standard','jour',1,325,300), ('standard','semaine',7,1030,1000),
 ('standard','mois',30,3070,3000), ('standard','annee',365,24070,25000),
 ('premium','jour',1,525,500), ('premium','semaine',7,1830,1800),
 ('premium','mois',30,5070,5000), ('premium','annee',365,40070,40000);

do $grille$
declare acteur uuid;
begin
  select c.primary_admin_id into strict acteur
  from public.platform_admin_control c
    join public.profiles p on p.id=c.primary_admin_id
  where c.singleton and p.role::text='admin';
  if exists (
    select 1 from grille_scolaire_ronde g
    where (select count(*) from public.plans p where p.tier::text=g.tier and p.period::text=g.period) <> 1
      or not exists (
        select 1 from public.plans p
        where p.tier::text=g.tier and p.period::text=g.period and p.active=true
          and p.duration_days=g.jours and p.price_xof in (g.ancien,g.nouveau)
      )
  ) then raise exception 'TARIF_SCOLAIRE_INATTENDU : la grille n’a pas été modifiée'; end if;

  with changement as (
    update public.plans p set price_xof=g.nouveau
    from grille_scolaire_ronde g
    where p.tier::text=g.tier and p.period::text=g.period and p.active=true
      and p.duration_days=g.jours and p.price_xof=g.ancien
    returning p.id, p.tier::text as tier, p.period::text as period, g.ancien, g.nouveau
  )
  insert into public.admin_audit_logs(actor_id, action, resource_type, resource_id, result, details)
  select acteur, 'offer.price.updated', 'plans', id::text, 'success',
    jsonb_build_object('tier',tier, 'period',period,'previous_price_xof',ancien,'price_xof',nouveau)
  from changement;
end
$grille$;

commit;
