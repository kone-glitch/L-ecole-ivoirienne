-- Retour en arrière, après avoir remis l'ancien code du site.
-- Les leçons numérotées restent dans la bibliothèque, avec leur état (publiée ou masquée).
begin;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.unschedule('lecons-programmees'); end if;
end $$;
drop trigger lecon_cadenas on public.ai_knowledge;
drop trigger lecon_tuteur on public.resources;
drop trigger lecon_tuteur_retrait on public.resources;
drop function public.lecon_garder_cadenas();
drop function public.lecon_suivre_tuteur();
drop function public.lecons_publication(integer, integer, text, jsonb);
drop function public.lecons_publier_dues();
drop function public.lecons_etat();
alter table public.resources drop constraint resources_programme_verrouille, drop constraint resources_lecon_classe,
  drop column publier_le, drop column cle_lecon;
update public.ai_knowledge set active = true where clair_origine = 'clair';
commit;
