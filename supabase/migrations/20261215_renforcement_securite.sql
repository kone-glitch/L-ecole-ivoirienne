-- Renforcement de sécurité issu de l'audit du 15/12/2026.
-- À appliquer APRÈS le déploiement du code qui écrit les réponses du tuteur côté serveur.
begin;

-- 1. Le numéro de téléphone sert désormais à se connecter : il ne peut plus être
--    modifié directement par l'utilisateur, seulement par le serveur (après code SMS).
revoke update (phone) on table public.profiles from authenticated;

-- 2. Messages : l'élève n'enregistre que ses propres questions ; les réponses du
--    tuteur sont écrites par le serveur. Plus de modification de messages existants,
--    hormis la colonne feedback (avis sur une réponse).
drop policy if exists msg_insert on public.messages;
create policy msg_insert on public.messages
  for insert to authenticated
  with check (
    role = 'user'
    and exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id and c.student_id = auth.uid()
    )
  );
revoke update on table public.messages from authenticated;
grant update (feedback) on table public.messages to authenticated;

-- 3. Chemin de recherche figé pour les fonctions de recherche du tuteur.
alter function public.match_chunks(vector, integer, integer, integer)
  set search_path = public, extensions, pg_temp;
alter function public.search_course_passages(integer, text, integer)
  set search_path = public, extensions, pg_temp;

commit;
