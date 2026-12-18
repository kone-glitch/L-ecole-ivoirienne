begin;

-- Ce réglage n'intervient ni dans la mesure des tokens, ni dans la facturation.
create table public.ai_display_settings (
  singleton boolean primary key default true check (singleton),
  syllables_per_token numeric(7,4) null check (syllables_per_token between 0.0001 and 100)
);
insert into public.ai_display_settings(singleton) values (true);
alter table public.ai_display_settings enable row level security;
revoke all on table public.ai_display_settings from public, anon, authenticated, service_role;
grant select on table public.ai_display_settings to service_role;
grant update (syllables_per_token) on table public.ai_display_settings to service_role;

commit;
