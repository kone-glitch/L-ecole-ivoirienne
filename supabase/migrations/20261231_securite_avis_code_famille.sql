-- Renforcement de sécurité (revue du 2026-12-15)
-- 1. Avis : plus d'insertion directe par l'API publique ; tout passe par le serveur, avec une limite d'envoi.
-- 2. Code famille : les essais ratés sont comptés pour bloquer la recherche de codes au hasard.

-- 1. Avis
alter table public.site_reviews
  add column if not exists sender_hash text check (sender_hash is null or length(sender_hash) between 8 and 64);
create index if not exists site_reviews_sender_recent_idx on public.site_reviews (sender_hash, created_at);
create index if not exists site_reviews_created_at_idx on public.site_reviews (created_at);

drop policy if exists "Visitors can submit private site reviews" on public.site_reviews;
revoke insert on table public.site_reviews from anon, authenticated;
revoke all on table public.site_reviews from anon, authenticated;
grant select, insert, update, delete on table public.site_reviews to service_role;

-- 2. Essais de code famille
create table if not exists public.family_link_attempts (
  id bigint generated always as identity primary key,
  parent_id uuid not null references public.profiles (id) on delete cascade,
  success boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists family_link_attempts_parent_idx on public.family_link_attempts (parent_id, created_at);
create index if not exists family_link_attempts_created_idx on public.family_link_attempts (created_at);

alter table public.family_link_attempts enable row level security;
revoke all on public.family_link_attempts from anon, authenticated;
grant select, insert, delete on public.family_link_attempts to service_role;
grant usage, select on sequence public.family_link_attempts_id_seq to service_role;
