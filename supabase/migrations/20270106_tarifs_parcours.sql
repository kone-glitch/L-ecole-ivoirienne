-- Tarifs préparés pour les offres concours et combinée (scolarité + concours).
-- Table séparée de public.plans : tout forfait actif de plans est vendu comme un abonnement scolaire.
-- Rien ici n'est achetable tant que les droits par parcours (étape 4) n'existent pas.
-- Tarifs fixés sur délégation du propriétaire le 15/12/2026, modifiables dans l'administration.
-- public.plans n'est pas modifiée.
begin;

create table public.plans_parcours (
  id smallint generated always as identity primary key,
  parcours text not null check (parcours in ('concours', 'combine')),
  tier public.access_tier not null check (tier::text in ('standard', 'premium')),
  period public.billing_period not null,
  duration_days integer not null check (duration_days > 0),
  price_xof integer not null check (price_xof between 200 and 10000000 and price_xof % 5 = 0),
  updated_at timestamptz not null default now(),
  unique (parcours, tier, period)
);

insert into public.plans_parcours (parcours, tier, period, duration_days, price_xof) values
  ('concours', 'standard', 'jour', 1, 420),
  ('concours', 'standard', 'semaine', 7, 1520),
  ('concours', 'standard', 'mois', 30, 4020),
  ('concours', 'standard', 'annee', 365, 35020),
  ('concours', 'premium', 'jour', 1, 720),
  ('concours', 'premium', 'semaine', 7, 2520),
  ('concours', 'premium', 'mois', 30, 7020),
  ('concours', 'premium', 'annee', 365, 60020),
  ('combine', 'standard', 'jour', 1, 620),
  ('combine', 'standard', 'semaine', 7, 2020),
  ('combine', 'standard', 'mois', 30, 5520),
  ('combine', 'standard', 'annee', 365, 48020),
  ('combine', 'premium', 'jour', 1, 1020),
  ('combine', 'premium', 'semaine', 7, 3520),
  ('combine', 'premium', 'mois', 30, 9520),
  ('combine', 'premium', 'annee', 365, 84020);

alter table public.plans_parcours enable row level security;
revoke all on table public.plans_parcours from public, anon, authenticated, service_role;
grant select on table public.plans_parcours to service_role;
grant update (price_xof, updated_at) on table public.plans_parcours to service_role;

commit;
