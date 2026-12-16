begin;
grant select on
  public.ai_global_usage, public.ai_knowledge, public.app_settings, public.conversations, public.messages,
  public.payments, public.quiz_attempts, public.resource_chunks, public.study_sessions,
  public.subscriptions, public.usage_daily, public.visit_counts
to anon;
alter function public.admin_site_review_stats() reset search_path;
alter default privileges in schema public grant insert, update, delete, truncate on tables to anon, authenticated;
commit;
