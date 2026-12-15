-- Aucune écriture directe dans la base depuis un navigateur.
-- À appliquer APRÈS le déploiement du code qui enregistre les questions du tuteur côté serveur.
begin;

-- Le site écrit toujours depuis le serveur. Les règles RLS bloquaient déjà l'essentiel ;
-- un élève pouvait toutefois enregistrer sans limite des messages, des conversations,
-- des résultats de quiz et des temps d'étude en appelant la base directement.
revoke insert, update, delete, truncate on table
  public.ai_global_usage, public.ai_knowledge, public.app_settings, public.payments, public.plans,
  public.quiz_attempts, public.quiz_questions, public.resource_chunks, public.resources,
  public.study_sessions, public.subscriptions, public.tier_limits, public.usage_daily, public.visit_counts
  from public, anon, authenticated;

-- Conservés : effacer son propre historique et noter une réponse, limités par les règles RLS.
revoke insert, update, truncate on table public.conversations from public, anon, authenticated;
revoke insert, delete, truncate on table public.messages from public, anon, authenticated;
revoke delete on table public.conversations from anon;

commit;
