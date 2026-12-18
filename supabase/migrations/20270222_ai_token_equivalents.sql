begin;

-- Uniquement l'affichage. Aucune écriture dans les quotas, soldes ou coûts.
alter table public.ai_display_settings
  add column conversion_tokens integer not null default 1 check (conversion_tokens between 1 and 1000000),
  add column conversion_syllables numeric(12,4) check (conversion_syllables between 0.0001 and 1000000),
  add column conversion_words numeric(12,4) check (conversion_words between 0.0001 and 1000000);

update public.ai_display_settings set conversion_syllables = syllables_per_token where singleton;
grant update (conversion_tokens, conversion_syllables, conversion_words) on public.ai_display_settings to service_role;
notify pgrst, 'reload schema';

commit;
