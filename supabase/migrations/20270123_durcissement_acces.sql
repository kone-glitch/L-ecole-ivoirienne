-- Deuxième verrou : les visiteurs sans compte n'ont plus aucun droit de lecture sur les données privées.
-- Les règles RLS les bloquaient déjà ; désormais la demande elle-même est refusée.
-- Aucune donnée n'est modifiée. Retour arrière : supabase/rollback/20270123_durcissement_acces.sql
begin;

revoke select on
  public.ai_global_usage, public.ai_knowledge, public.app_settings, public.conversations, public.messages,
  public.payments, public.quiz_attempts, public.resource_chunks, public.study_sessions,
  public.subscriptions, public.usage_daily, public.visit_counts
from anon;

-- Fonction interne de la base, jamais appelée par le site.
do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
alter function public.admin_site_review_stats() set search_path = public, pg_temp;

-- La ligne modifiée doit encore appartenir à la même personne.
alter policy profiles_update_self on public.profiles with check (id = auth.uid());
alter policy msg_feedback on public.messages with check (
  exists (select 1 from public.conversations c where c.id = messages.conversation_id and c.student_id = auth.uid()));

-- Les prochaines tables naissent fermées en écriture pour les navigateurs.
alter default privileges in schema public revoke insert, update, delete, truncate on tables from anon, authenticated;

commit;
