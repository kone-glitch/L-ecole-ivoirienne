-- Replace short family codes and bound attempts to link a student account.
alter table public.profiles
  alter column family_code type text using family_code::text;

alter table public.profiles
  add column if not exists family_link_attempt_window_started_at timestamptz,
  add column if not exists family_link_attempt_count smallint not null default 0;

-- Old six-character codes must not remain valid after the application switches formats.
update public.profiles
set family_code = null
where role::text = 'student'
  and family_code is not null;

create or replace function public.enregistrer_tentative_liaison_famille(p_parent_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_now timestamptz := clock_timestamp();
begin
  update public.profiles
  set family_link_attempt_window_started_at = case
        when family_link_attempt_window_started_at is null
          or family_link_attempt_window_started_at <= v_now - interval '1 hour'
          then v_now
        else family_link_attempt_window_started_at
      end,
      family_link_attempt_count = case
        when family_link_attempt_window_started_at is null
          or family_link_attempt_window_started_at <= v_now - interval '1 hour'
          then 1
        else family_link_attempt_count + 1
      end
  where id = p_parent_id
    and role::text = 'parent'
    and (
      family_link_attempt_window_started_at is null
      or family_link_attempt_window_started_at <= v_now - interval '1 hour'
      or family_link_attempt_count < 10
    );

  return found;
end;
$$;

revoke all on function public.enregistrer_tentative_liaison_famille(uuid)
  from public, anon, authenticated;
grant execute on function public.enregistrer_tentative_liaison_famille(uuid)
  to service_role;

-- A compact counter keeps dashboard work constant and caps retained review storage.
create table if not exists public.site_review_stats (
  singleton boolean primary key default true check (singleton),
  total_stars bigint not null check (total_stars >= 0),
  review_count bigint not null check (review_count >= 0),
  max_review_count bigint not null check (max_review_count > 0)
);

with current_reviews as (
  select coalesce(sum(rating), 0)::bigint as total_stars,
         count(*)::bigint as review_count
  from public.site_reviews
)
insert into public.site_review_stats (
  singleton, total_stars, review_count, max_review_count
)
select true, total_stars, review_count, greatest(review_count + 10000, 10000)
from current_reviews
on conflict (singleton) do nothing;

alter table public.site_review_stats enable row level security;
revoke all on table public.site_review_stats from public, anon, authenticated, service_role;

create or replace function public.maintain_site_review_stats()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    update public.site_review_stats
    set total_stars = total_stars + new.rating,
        review_count = review_count + 1
    where singleton = true;
    return new;
  elsif tg_op = 'DELETE' then
    update public.site_review_stats
    set total_stars = total_stars - old.rating,
        review_count = review_count - 1
    where singleton = true;
    return old;
  else
    update public.site_review_stats
    set total_stars = total_stars - old.rating + new.rating
    where singleton = true;
    return new;
  end if;
end;
$$;

revoke all on function public.maintain_site_review_stats() from public, anon, authenticated;

drop trigger if exists site_reviews_maintain_stats on public.site_reviews;
create trigger site_reviews_maintain_stats
after insert or update or delete on public.site_reviews
for each row execute function public.maintain_site_review_stats();

create or replace function public.refuse_site_review_overflow()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_review_count bigint;
  v_max_review_count bigint;
begin
  select review_count, max_review_count
  into v_review_count, v_max_review_count
  from public.site_review_stats
  where singleton = true
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'review_stats_unavailable';
  end if;

  if v_review_count >= v_max_review_count then
    raise exception using errcode = 'P0001', message = 'review_capacity_reached';
  end if;

  return new;
end;
$$;

revoke all on function public.refuse_site_review_overflow() from public, anon, authenticated;

drop trigger if exists site_reviews_enforce_capacity on public.site_reviews;
create trigger site_reviews_enforce_capacity
before insert on public.site_reviews
for each row execute function public.refuse_site_review_overflow();

create or replace function public.admin_site_review_stats()
returns table (total_stars bigint, review_count bigint)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select stats.total_stars, stats.review_count
  from public.site_review_stats as stats
  where stats.singleton = true;
$$;

revoke all on function public.admin_site_review_stats() from public, anon, authenticated;
grant execute on function public.admin_site_review_stats() to service_role;

-- Stop direct public writes; the server RPC below is the only public submission path.
revoke insert (rating, message, display_name, email)
  on table public.site_reviews from public, anon, authenticated;
revoke all privileges on table public.site_reviews from public, anon, authenticated;
drop policy if exists "Visitors can submit private site reviews" on public.site_reviews;

create table if not exists public.site_review_rate_limits (
  address_fingerprint text primary key
    check (address_fingerprint ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  attempt_count smallint not null check (attempt_count between 1 and 5),
  updated_at timestamptz not null
);

create index if not exists site_review_rate_limits_updated_at_idx
  on public.site_review_rate_limits(updated_at);

alter table public.site_review_rate_limits enable row level security;
revoke all on table public.site_review_rate_limits from public, anon, authenticated, service_role;

create table if not exists public.site_review_rate_limit_state (
  singleton boolean primary key default true check (singleton),
  entry_count bigint not null check (entry_count >= 0),
  max_entry_count bigint not null check (max_entry_count = 100000),
  check (entry_count <= max_entry_count)
);

with current_fingerprints as (
  select count(*)::bigint as entry_count
  from public.site_review_rate_limits
)
insert into public.site_review_rate_limit_state (singleton, entry_count, max_entry_count)
select true, entry_count, 100000
from current_fingerprints
on conflict (singleton) do nothing;

alter table public.site_review_rate_limit_state enable row level security;
revoke all on table public.site_review_rate_limit_state from public, anon, authenticated, service_role;

create or replace function public.consumir_limite_avis_site(p_empreinte_adresse text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_started_at timestamptz;
  v_attempt_count smallint;
  v_fingerprint_count bigint;
  v_max_fingerprint_count bigint;
  v_pruned bigint;
begin
  select window_started_at, attempt_count
  into v_started_at, v_attempt_count
  from public.site_review_rate_limits
  where address_fingerprint = p_empreinte_adresse
  for update;

  if found then
    if v_started_at <= v_now - interval '1 hour' then
      update public.site_review_rate_limits
      set window_started_at = v_now,
          attempt_count = 1,
          updated_at = v_now
      where address_fingerprint = p_empreinte_adresse;
      return true;
    elsif v_attempt_count >= 5 then
      return false;
    else
      update public.site_review_rate_limits
      set attempt_count = attempt_count + 1,
          updated_at = v_now
      where address_fingerprint = p_empreinte_adresse;
      return true;
    end if;
  end if;

  -- Only new fingerprints contend on this row; existing clients update their own row.
  select entry_count, max_entry_count
  into v_fingerprint_count, v_max_fingerprint_count
  from public.site_review_rate_limit_state
  where singleton = true
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'rate_limiter_unavailable';
  end if;

  delete from public.site_review_rate_limits
  where updated_at < v_now - interval '24 hours';
  get diagnostics v_pruned = row_count;

  if v_pruned > 0 then
    update public.site_review_rate_limit_state
    set entry_count = entry_count - v_pruned
    where singleton = true
    returning entry_count into v_fingerprint_count;
    if not found then
      raise exception using errcode = 'P0001', message = 'rate_limiter_unavailable';
    end if;
  end if;

  -- A concurrent request may have inserted this fingerprint while we waited for the counter.
  select window_started_at, attempt_count
  into v_started_at, v_attempt_count
  from public.site_review_rate_limits
  where address_fingerprint = p_empreinte_adresse
  for update;

  if found then
    if v_started_at <= v_now - interval '1 hour' then
      update public.site_review_rate_limits
      set window_started_at = v_now,
          attempt_count = 1,
          updated_at = v_now
      where address_fingerprint = p_empreinte_adresse;
      return true;
    elsif v_attempt_count >= 5 then
      return false;
    else
      update public.site_review_rate_limits
      set attempt_count = attempt_count + 1,
          updated_at = v_now
      where address_fingerprint = p_empreinte_adresse;
      return true;
    end if;
  end if;

  if v_fingerprint_count >= v_max_fingerprint_count then
    return false;
  end if;

  insert into public.site_review_rate_limits (
    address_fingerprint, window_started_at, attempt_count, updated_at
  ) values (p_empreinte_adresse, v_now, 1, v_now);

  update public.site_review_rate_limit_state
  set entry_count = entry_count + 1
  where singleton = true
  returning entry_count into v_fingerprint_count;
  if not found then
    raise exception using errcode = 'P0001', message = 'rate_limiter_unavailable';
  end if;

  return true;
end;
$$;

revoke all on function public.consumir_limite_avis_site(text)
  from public, anon, authenticated, service_role;

create or replace function public.soumettre_avis_site(
  p_rating integer,
  p_message text,
  p_display_name text,
  p_email text,
  p_empreinte_adresse text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_rating is null or p_rating not between 1 and 5
     or p_message is null or char_length(btrim(p_message)) not between 10 and 2000
     or (p_display_name is not null and char_length(p_display_name) > 80)
     or (p_email is not null and (
       char_length(p_email) > 254
       or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     ))
     or p_empreinte_adresse is null
     or p_empreinte_adresse !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'invalid_site_review';
  end if;

  if exists (
    select 1
    from public.site_review_stats
    where singleton = true
      and review_count >= max_review_count
  ) then
    raise exception using errcode = 'P0001', message = 'review_capacity_reached';
  end if;

  if not public.consumir_limite_avis_site(p_empreinte_adresse) then
    raise exception using errcode = 'P0001', message = 'rate_limited';
  end if;

  insert into public.site_reviews (rating, message, display_name, email)
  values (p_rating, btrim(p_message), nullif(btrim(p_display_name), ''), nullif(btrim(p_email), ''));
end;
$$;

revoke all on function public.soumettre_avis_site(integer, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.soumettre_avis_site(integer, text, text, text, text)
  to service_role;
