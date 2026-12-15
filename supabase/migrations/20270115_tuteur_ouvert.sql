-- Tuteur ouvert à toutes les classes : prépare Claude Haiku 5.5 et ATHENA.
-- Après cette migration, RIEN n'est ouvert : le tuteur actuel continue de répondre.
-- L'administrateur ouvre ensuite dans « Intelligence » : 1. « Conditions vérifiées » sur le modèle,
-- 2. activation d'ATHENA. Désactiver ATHENA rétablit le tuteur précédent.
-- Aucun plafond de dépense, crédit, réserve, tarif ou quota n'est modifié.
begin;

-- Au-delà de 100 000 tokens le tarif augmente : la limite d'entrée reste bien en dessous.
insert into public.ai_models
  (id, name, provider, input_usd_per_m, output_usd_per_m, context_length, max_input_tokens,
   vision, tools, reasoning, enabled, minors_verified, terms_note, prices_checked_at)
values
  ('anthropic/claude-haiku-5.5', 'LEI Horizon', 'Anthropic', 0.10, 0.50, 1000000, 60000,
   true, true, true, true, false,
   'Lu le 15/12/2026 : usage par des mineurs admis pour une organisation si elle met en place des protections (âge, filtrage, suivi et signalement, information), dit clairement que c''est une IA et respecte les lois applicables. À confirmer par le propriétaire avant ouverture.',
   '2026-12-15')
on conflict (id) do nothing;

update public.ai_tier_models set primary_model = 'anthropic/claude-haiku-5.5', fallback_model = null;

-- 2 500 tokens : un cours complet tient en une réponse. Coût maximal inchangé (0,01 $ par requête).
update public.ai_agents set ready = true, max_output_tokens = 2500 where id = 'athena';

commit;
