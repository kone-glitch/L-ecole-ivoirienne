create table if not exists public.site_reviews (
  id uuid primary key default gen_random_uuid(),
  rating smallint not null check (rating between 1 and 5),
  message text not null check (char_length(btrim(message)) between 10 and 2000),
  display_name text check (display_name is null or char_length(display_name) <= 80),
  email text check (email is null or char_length(email) <= 254),
  status text not null default 'new' check (status in ('new', 'read')),
  created_at timestamptz not null default now()
);

alter table public.site_reviews enable row level security;

revoke all on table public.site_reviews from anon, authenticated;
grant insert (rating, message, display_name, email)
  on table public.site_reviews to anon, authenticated;
grant select, update, delete on table public.site_reviews to service_role;

drop policy if exists "Visitors can submit private site reviews" on public.site_reviews;
create policy "Visitors can submit private site reviews"
  on public.site_reviews
  for insert
  to anon, authenticated
  with check (
    status = 'new'
    and rating between 1 and 5
    and char_length(btrim(message)) between 10 and 2000
    and (display_name is null or char_length(display_name) <= 80)
    and (email is null or char_length(email) <= 254)
  );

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
