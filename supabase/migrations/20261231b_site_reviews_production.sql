-- Avis du site : la table n'avait jamais été créée en production.
-- Version directement protégée : aucun accès public, les avis passent uniquement par le serveur (/api/avis),
-- qui limite le nombre d'envois par expéditeur et au total.

create table if not exists public.site_reviews (
  id uuid primary key default gen_random_uuid(),
  rating smallint not null check (rating between 1 and 5),
  message text not null check (char_length(btrim(message)) between 10 and 2000),
  display_name text check (display_name is null or char_length(display_name) <= 80),
  email text check (email is null or char_length(email) <= 254),
  status text not null default 'new' check (status in ('new', 'read')),
  sender_hash text check (sender_hash is null or length(sender_hash) between 8 and 64),
  created_at timestamptz not null default now()
);
alter table public.site_reviews
  add column if not exists sender_hash text check (sender_hash is null or length(sender_hash) between 8 and 64);
create index if not exists site_reviews_sender_recent_idx on public.site_reviews (sender_hash, created_at);
create index if not exists site_reviews_created_at_idx on public.site_reviews (created_at);

alter table public.site_reviews enable row level security;
drop policy if exists "Visitors can submit private site reviews" on public.site_reviews;
revoke all on table public.site_reviews from anon, authenticated;
grant select, insert, update, delete on table public.site_reviews to service_role;

create or replace function public.admin_site_review_stats()
returns table (total_stars bigint, review_count bigint)
language sql
stable
as $$
  select coalesce(sum(rating), 0)::bigint, count(*)::bigint
  from public.site_reviews;
$$;
revoke all on function public.admin_site_review_stats() from public, anon, authenticated;
grant execute on function public.admin_site_review_stats() to service_role;
