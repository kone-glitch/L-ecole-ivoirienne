-- Ne retire que le classement rapporté ; ressources, quiz et dates ne changent pas.
begin;
drop function if exists public.ordre_lecons_regler(integer,integer,jsonb);
drop table if exists public.ordre_lecons;
commit;
