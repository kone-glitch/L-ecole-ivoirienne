alter table public.payments
  add column if not exists payment_method text;

create index if not exists payments_jeko_reference_idx
  on public.payments (provider_ref)
  where provider = 'jeko' and provider_ref is not null;
