-- Allow whole-FCFA prices and apply the requested one-time increase to current plans.
alter table public.plans
  drop constraint if exists prix_multiple_100;

-- Match the previous values so replaying this migration cannot add 20 twice.
update public.plans as p
set price_xof = p.price_xof + 20
where (p.id, p.price_xof) in (
  values
    (1, 300),
    (2, 1000),
    (3, 3000),
    (4, 25000),
    (5, 500),
    (6, 1800),
    (7, 5000),
    (8, 45000)
);
