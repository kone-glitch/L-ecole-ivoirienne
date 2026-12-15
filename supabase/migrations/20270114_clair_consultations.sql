-- Contrôle des consultations de Clair par les agents : des compteurs par jour, sans élève, sans question.
-- Nécessite 20270101. À appliquer AVANT le code du site. Additif : aucune donnée existante ne change.
begin;

create table public.clair_consultations (
  jour date not null default (now() at time zone 'Africa/Abidjan')::date,
  agent_id text not null references public.ai_agents(id) on delete cascade,
  zone text not null check (char_length(zone) between 2 and 120),
  offre public.access_tier not null,
  -- valide : leçon relue par l'administrateur. site : lecture directe de Clair. aucune : rien de trouvé.
  origine text not null check (origine in ('valide', 'site', 'aucune')),
  nombre integer not null default 1 check (nombre > 0),
  primary key (jour, agent_id, zone, offre, origine)
);
alter table public.clair_consultations enable row level security;
revoke all on table public.clair_consultations from public, anon, authenticated, service_role;
grant select on table public.clair_consultations to service_role;

create function public.clair_noter(p_agent text, p_zone text, p_offre text, p_origine text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.clair_consultations (agent_id, zone, offre, origine)
  values (p_agent, left(p_zone, 120), p_offre::public.access_tier, p_origine)
  on conflict (jour, agent_id, zone, offre, origine) do update set nombre = clair_consultations.nombre + 1;
$$;
revoke all on function public.clair_noter(text, text, text, text) from public, anon, authenticated;
grant execute on function public.clair_noter(text, text, text, text) to service_role;

commit;
