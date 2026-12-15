-- Activation des 11 agents internes, demandée par le propriétaire le 15/12/2026.
-- Utilisables seulement par l'administrateur principal, dans /admin/intelligence/missions.
-- Aucune dépense ici : les requêtes payantes restent soumises à ai_budget_control.paid_enabled.
-- Les 14 tuteurs destinés aux élèves ne sont pas concernés : aucun modèle n'est vérifié pour les mineurs.
begin;

-- Modèles disposant d'un hébergeur sans conservation au prix enregistré. minors_verified reste à faux.
update public.ai_models set enabled = true
where id in ('mistralai/mistral-small-3.2-24b-instruct', 'mistralai/ministral-8b-2512',
  'mistralai/mistral-nemo', 'deepseek/deepseek-v4-flash-0731');

update public.ai_agents set
  ready = true,
  enabled = true,
  primary_model = coalesce(primary_model, case
    when id in ('x9', 'leader', 'architect', 'sentinel', 'data', 'midas') then 'deepseek/deepseek-v4-flash-0731'
    else 'mistralai/mistral-small-3.2-24b-instruct' end),
  fallback_model = case when primary_model is not null then fallback_model
    when id in ('x9', 'leader', 'architect', 'sentinel', 'data', 'midas') then 'mistralai/mistral-small-3.2-24b-instruct'
    else 'mistralai/ministral-8b-2512' end
where not for_students;

commit;
