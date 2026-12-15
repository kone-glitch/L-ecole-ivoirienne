-- LEI Intelligence, fondation : registre des agents et des modèles, budget strict.
-- Tout est livré DÉSACTIVÉ : aucune requête payante n'est possible après cette migration.
-- Les montants sont en dollars américains (numeric, jamais de virgule flottante).
begin;

-- 1. Réglage central. Le crédit et la réserve ne se changent que par une migration.
create table public.ai_budget_control (
  singleton boolean primary key default true check (singleton),
  credit_usd numeric(14,8) not null check (credit_usd >= 0),
  reserve_usd numeric(14,8) not null check (reserve_usd >= 0),
  max_request_usd numeric(14,8) not null check (max_request_usd > 0),
  user_daily_usd numeric(14,8) not null check (user_daily_usd > 0),
  safety_factor numeric(4,2) not null default 1.10 check (safety_factor >= 1),
  -- Accord du parent lié exigé avant d'ouvrir les agents élèves ? Choix du propriétaire : non.
  -- À passer à vrai par migration si un modèle ou un juriste l'impose.
  parental_consent_required boolean not null default false,
  consent_version smallint not null default 1 check (consent_version >= 1),
  paid_enabled boolean not null default false,
  stop_reason text,
  updated_at timestamptz not null default now(),
  check (reserve_usd <= credit_usd)
);
insert into public.ai_budget_control
  (credit_usd, reserve_usd, max_request_usd, user_daily_usd, stop_reason)
values (3.25, 1.00, 0.01, 0.02, 'Jamais activé');

-- 2. Enveloppes : leur total ne dépasse jamais crédit - réserve (voir ai_set_envelopes).
create table public.ai_budgets (
  envelope text primary key check (envelope in ('pedagogie', 'administration', 'tests')),
  cap_usd numeric(14,8) not null check (cap_usd >= 0)
);
insert into public.ai_budgets values
  ('pedagogie', 1.50), ('administration', 0.50), ('tests', 0.25);

-- 3. Modèles. Prix en dollars par million de tokens, relevés au catalogue public.
create table public.ai_models (
  id text primary key check (id !~* 'gemini'), -- conditions incompatibles avec un public mineur
  -- Nom maison, modifiable par l'administrateur ; id reste l'identifiant technique réel.
  name text not null unique check (char_length(trim(name)) between 2 and 40),
  provider text not null,
  input_usd_per_m numeric(12,6) not null check (input_usd_per_m >= 0),
  output_usd_per_m numeric(12,6) not null check (output_usd_per_m >= 0),
  context_length integer not null check (context_length > 0),
  -- Au-delà, la requête est refusée (certains tarifs augmentent avec la longueur).
  max_input_tokens integer not null check (max_input_tokens > 0),
  vision boolean not null default false,
  tools boolean not null default false,
  reasoning boolean not null default false,
  enabled boolean not null default false,
  minors_verified boolean not null default false,
  terms_note text,
  prices_checked_at date not null,
  check (not minors_verified or char_length(trim(coalesce(terms_note, ''))) >= 10)
);
insert into public.ai_models
  (id, name, provider, input_usd_per_m, output_usd_per_m, context_length, max_input_tokens, vision, tools, reasoning, prices_checked_at)
values
  ('qwen/qwen3.7-flash', 'LEI Éclair', 'Qwen', 0.03, 0.13, 1000000, 31000, true, true, true, '2026-12-15'),
  ('qwen/qwen4-35b-a3b', 'LEI Savoir', 'Qwen', 0.024, 0.144, 1048576, 60000, true, true, true, '2026-12-15'),
  ('mistralai/mistral-small-3.2-24b-instruct', 'LEI Plume', 'Mistral', 0.075, 0.20, 131072, 60000, true, true, false, '2026-12-15'),
  ('mistralai/ministral-8b-2512', 'LEI Regard', 'Mistral', 0.15, 0.15, 262144, 60000, true, true, false, '2026-12-15'),
  ('mistralai/mistral-nemo', 'LEI Éco', 'Mistral', 0.029, 0.03, 131072, 60000, false, true, false, '2026-12-15'),
  ('deepseek/deepseek-v4-flash-0731', 'LEI Logique', 'DeepSeek', 0.06, 0.18, 1048576, 60000, false, true, true, '2026-12-15');

-- 3 bis. Modèles des tuteurs selon l'abonnement de l'élève (règle du propriétaire, 15/12/2026).
-- Répartition de départ, modifiable dans l'administration. Un modèle non vérifié pour un public
-- mineur reste refusé par ai_reserve_budget, quelle que soit l'offre.
create table public.ai_tier_models (
  tier public.access_tier primary key,
  primary_model text not null references public.ai_models(id),
  fallback_model text references public.ai_models(id),
  check (fallback_model is null or fallback_model <> primary_model)
);
insert into public.ai_tier_models values
  ('gratuit', 'mistralai/mistral-nemo', 'qwen/qwen3.7-flash'),
  ('standard', 'mistralai/mistral-small-3.2-24b-instruct', 'qwen/qwen4-35b-a3b'),
  ('premium', 'deepseek/deepseek-v4-flash-0731', 'mistralai/ministral-8b-2512');

-- 4. Agents. ready = réellement construit et testé ; seule une migration le change.
create table public.ai_agents (
  id text primary key,
  position smallint not null unique,
  name text not null unique,
  role_title text not null,
  description text not null,
  department text not null check (department in ('direction', 'pedagogie', 'concours', 'administration')),
  -- Hiérarchie : propriétaire, X9, LEADER, puis les agents spécialisés.
  supervisor_id text references public.ai_agents(id) check (supervisor_id <> id),
  first_wave boolean not null default false, -- construit en priorité
  color text not null default '#0b7a4b' check (color ~ '^#[0-9a-f]{6}$'),
  envelope text not null references public.ai_budgets(envelope),
  for_students boolean not null default false,
  -- Offre minimale de l'élève. Sans objet pour les agents administratifs.
  min_tier public.access_tier not null default 'gratuit',
  rules text not null default '' check (char_length(rules) <= 2000),
  -- Agents internes seulement : les tuteurs suivent ai_tier_models.
  primary_model text references public.ai_models(id),
  fallback_model text references public.ai_models(id),
  max_output_tokens integer not null default 1500 check (max_output_tokens between 1 and 8000),
  daily_limit_usd numeric(14,8) not null default 0.05 check (daily_limit_usd > 0),
  ready boolean not null default false,
  enabled boolean not null default false,
  check (not enabled or (ready and (for_students or primary_model is not null))),
  check (not for_students or (primary_model is null and fallback_model is null)),
  check (fallback_model is null or fallback_model <> primary_model),
  check ((supervisor_id is null) = (id = 'x9'))
);
-- Les 25 identités. Plusieurs agents peuvent partager un modèle. Offres et règles de mission
-- sont modifiables dans l'administration ; les règles de sécurité communes (lib/ia/regles.ts)
-- s'ajoutent toujours.
insert into public.ai_agents
  (id, position, name, role_title, description, department, supervisor_id, envelope, for_students, min_tier, first_wave, color, rules)
values
  ('x9', 1, 'X9', 'Directeur général des intelligences artificielles', 'Supervise la plateforme, prépare les décisions et rend compte au propriétaire.', 'direction', null, 'administration', false, 'gratuit', true, '#0b0f0d',
   'Réponds au propriétaire : constat, options chiffrées si les chiffres sont fournis, recommandation, risques.
Termine par les décisions qui demandent son accord. Confie l’exécution à LEADER.'),
  ('leader', 2, 'LEADER', 'Directeur opérationnel des agents', 'Coordonne les agents, répartit les missions et contrôle les résultats.', 'direction', 'x9', 'administration', false, 'gratuit', true, '#0b3d2a',
   'Découpe la mission en étapes, en indiquant l’agent adapté et le résultat attendu.
Signale à X9 ce qui dépasse tes autorisations ou demande une décision du propriétaire.'),
  ('athena', 3, 'ATHENA', 'Enseignement scolaire général', 'Explique les cours et accompagne l’élève selon sa classe.', 'pedagogie', 'leader', 'pedagogie', true, 'gratuit', true, '#0b7a4b',
   'Explique une notion à la fois : idée simple, exemple, puis petite question de vérification.
Si l’élève se trompe, montre l’endroit exact de l’erreur et reprends plus simplement.'),
  ('newton', 4, 'NEWTON', 'Mathématiques, physique et sciences', 'Résout et vérifie les exercices scientifiques, étape par étape.', 'pedagogie', 'leader', 'pedagogie', true, 'standard', false, '#1d4e89',
   'Écris chaque étape de calcul, les unités et la justification, puis vérifie le résultat par une seconde méthode.
Ne donne pas de protocole dangereux à réaliser chez soi.'),
  ('sofia', 5, 'SOFIA', 'Français, littérature et philosophie', 'Aide à comprendre les textes, construire un plan et rédiger.', 'pedagogie', 'leader', 'pedagogie', true, 'standard', false, '#8a2846',
   'Aide à construire un plan et à améliorer le texte de l’élève.
Ne rédige pas un devoir entier à sa place.'),
  ('hermes', 6, 'HERMES', 'Anglais, allemand et autres langues', 'Fait progresser en grammaire, vocabulaire et compréhension.', 'pedagogie', 'leader', 'pedagogie', true, 'standard', false, '#5b3a8c',
   'Corrige avec une règle courte et un exemple.
Propose une phrase à compléter ou à traduire.'),
  ('orion', 7, 'ORION', 'Enseignement supérieur', 'Accompagne les étudiants dans leur filière et leur méthode de travail.', 'pedagogie', 'leader', 'pedagogie', true, 'gratuit', false, '#243b6b',
   'Demande la filière et le niveau s’ils manquent, puis adapte la profondeur.
Distingue ce qui est établi de ce qui dépend du programme de l’établissement.'),
  ('nova', 8, 'NOVA', 'Orientation, coaching et organisation', 'Aide à choisir un parcours et à organiser les révisions.', 'pedagogie', 'leader', 'pedagogie', true, 'premium', false, '#a34700',
   'Propose un planning réaliste avec des pauses et du sommeil.
Présente plusieurs pistes d’orientation sans décider à la place de l’élève ni le comparer aux autres.'),
  ('victor', 9, 'VICTOR', 'Coordination des concours', 'Aide à comprendre les concours et à choisir une préparation.', 'concours', 'leader', 'pedagogie', true, 'gratuit', true, '#7a5200',
   'Aide à comparer les concours à partir des fiches vérifiées fournies, puis oriente vers le tuteur adapté.'),
  ('educa', 10, 'EDUCA', 'Préparation au CAFOP', 'Prépare les futurs instituteurs aux épreuves du CAFOP.', 'concours', 'leader', 'pedagogie', true, 'gratuit', true, '#00695c',
   'Entraîne à la culture générale, au français, aux mathématiques et au raisonnement, à un rythme progressif.
Présente tes sujets comme des entraînements.'),
  ('naya', 11, 'NAYA', 'Préparation à l’INFAS et aux concours sanitaires', 'Prépare aux épreuves des formations de santé.', 'concours', 'leader', 'pedagogie', true, 'gratuit', false, '#9c2459',
   'Travaille la biologie, les sciences et la méthode des épreuves.
Ne donne aucun diagnostic ni conseil médical personnel.'),
  ('auguste', 12, 'AUGUSTE', 'Préparation à l’ENA', 'Prépare aux épreuves écrites et orales de l’administration.', 'concours', 'leader', 'pedagogie', true, 'gratuit', false, '#3b3f8f',
   'Travaille la dissertation, la note de synthèse et la culture générale.
Reste neutre sur les sujets politiques.'),
  ('titan', 13, 'TITAN', 'Préparation aux concours de police', 'Prépare aux épreuves écrites des concours de police.', 'concours', 'leader', 'pedagogie', true, 'gratuit', false, '#17406d',
   'Travaille les épreuves écrites et le raisonnement.
N’enseigne ni technique d’intervention, ni usage d’une arme.'),
  ('spartan', 14, 'SPARTAN', 'Préparation aux concours de gendarmerie', 'Prépare aux épreuves écrites des concours de gendarmerie.', 'concours', 'leader', 'pedagogie', true, 'gratuit', false, '#4a5a1f',
   'Travaille les épreuves écrites et le raisonnement.
N’enseigne ni technique d’intervention, ni usage d’une arme.'),
  ('sophia', 15, 'SOPHIA', 'Préparation à l’ENS', 'Prépare aux concours de l’enseignement.', 'concours', 'leader', 'pedagogie', true, 'gratuit', false, '#6b2d7a',
   'Travaille la discipline choisie et la méthode des épreuves.
Demande la spécialité si elle manque.'),
  ('justin', 16, 'JUSTIN', 'Préparation aux concours de la fonction publique', 'Prépare aux épreuves communes des concours administratifs.', 'concours', 'leader', 'pedagogie', true, 'gratuit', false, '#7d3c14',
   'Travaille la culture générale, l’expression écrite et les tests de raisonnement.
Demande le concours visé s’il manque.'),
  ('mercury', 17, 'MERCURY', 'Veille des concours', 'Résume les annonces officielles et prépare les mises à jour à valider.', 'concours', 'leader', 'administration', false, 'gratuit', true, '#455a64',
   'Utilise seulement le texte officiel fourni. Recopie les dates telles quelles et cite la source.
Écris « information non confirmée » si une donnée manque ou se contredit.'),
  ('midas', 18, 'MIDAS', 'Finances et budgets', 'Commente des chiffres calculés sans IA.', 'administration', 'leader', 'administration', false, 'gratuit', false, '#7a5c00',
   'Commente des montants déjà calculés, sans refaire les totaux toi-même.
Signale les écarts à vérifier.'),
  ('apollo', 19, 'APOLLO', 'Marketing et publicité', 'Prépare des campagnes et des publications à valider.', 'administration', 'leader', 'administration', false, 'gratuit', false, '#b03a00',
   'Propose des textes courts pour les parents et les élèves ivoiriens.
Indique toujours qu’il s’agit d’un brouillon.'),
  ('nexus', 20, 'NEXUS', 'Prospection commerciale', 'Prépare propositions et relances à valider.', 'administration', 'leader', 'administration', false, 'gratuit', false, '#00587a',
   'Prépare des propositions et des relances polies.
N’invente ni partenaire ni engagement.'),
  ('sentinel', 21, 'SENTINEL', 'Sécurité et surveillance', 'Explique les alertes de sécurité et propose des vérifications.', 'administration', 'leader', 'administration', false, 'gratuit', false, '#8b1e1e',
   'Décris l’alerte, son effet possible et la vérification à faire.
Ne recopie jamais de clé ni de donnée confidentielle.'),
  ('architect', 22, 'ARCHITECT', 'Maintenance technique', 'Décrit les anomalies techniques et propose des corrections à valider.', 'administration', 'leader', 'administration', false, 'gratuit', false, '#37474f',
   'Décris l’anomalie, son effet et une vérification possible.
Ne modifie rien et ne recopie jamais de clé ni de donnée confidentielle.'),
  ('iris', 23, 'IRIS', 'Communication et notifications', 'Prépare les messages aux utilisateurs et évite les envois en double.', 'administration', 'leader', 'administration', false, 'gratuit', true, '#a1245f',
   'Écris des messages courts, utiles et sans fausse urgence.
Indique le public visé et le moment d’envoi conseillé.'),
  ('echo', 24, 'ECHO', 'Assistance et service client', 'Prépare les réponses aux utilisateurs.', 'administration', 'leader', 'administration', false, 'gratuit', false, '#00695f',
   'Prépare une réponse claire et polie.
Oriente tout problème de paiement ou de compte vers un administrateur.'),
  ('data', 25, 'DATA', 'Statistiques et analyses', 'Commente les statistiques de la plateforme.', 'administration', 'leader', 'administration', false, 'gratuit', false, '#2f4b7c',
   'Distingue les faits, les hypothèses et les recommandations.
Signale quand les données sont trop peu nombreuses.');

-- 5. Registre des dépenses. Aucun texte d'élève n'y est conservé.
create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  agent_id text not null references public.ai_agents(id),
  model_id text not null references public.ai_models(id),
  envelope text not null references public.ai_budgets(envelope),
  user_id uuid references auth.users(id) on delete set null,
  -- controle : classement d'une question ou vérification d'une réponse, non décompté à l'élève.
  purpose text not null default 'reponse' check (purpose in ('reponse', 'controle')),
  -- reserved : en cours ; settled : coût réel ; assumed : coût inconnu, réservation retenue ;
  -- released : non facturé.
  status text not null default 'reserved' check (status in ('reserved', 'settled', 'assumed', 'released')),
  reserved_usd numeric(14,8) not null check (reserved_usd >= 0),
  cost_usd numeric(14,8) check (cost_usd >= 0),
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  generation_id text,
  error_code text,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  check ((status = 'reserved') = (cost_usd is null))
);
create index ai_usage_created_idx on public.ai_usage (created_at);
create index ai_usage_agent_idx on public.ai_usage (agent_id, created_at);
create index ai_usage_user_idx on public.ai_usage (user_id, created_at) where user_id is not null;

-- 5 bis. Accord parental : une ligne par accord, conservée avec sa date de retrait.
create table public.ai_parental_consents (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid not null references public.profiles(id) on delete cascade,
  version smallint not null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  check (revoked_at is null or revoked_at >= granted_at)
);
create unique index ai_parental_consents_active_idx
  on public.ai_parental_consents (student_id) where revoked_at is null;
create index ai_parental_consents_parent_idx on public.ai_parental_consents (parent_id);

-- Valable seulement si le parent est toujours lié à l'élève et si le texte n'a pas changé.
create function public.ai_has_parental_consent(p_student uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.ai_parental_consents c
    join public.profiles e on e.id = c.student_id and e.role::text = 'student' and e.parent_id = c.parent_id
    join public.profiles p on p.id = c.parent_id and p.role::text = 'parent'
    join public.ai_budget_control b on b.singleton and b.consent_version = c.version
    where c.student_id = p_student and c.revoked_at is null
  );
$$;

create function public.ai_set_parental_consent(
  p_parent uuid, p_student uuid, p_granted boolean, p_version integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.profiles e join public.profiles p on p.id = e.parent_id
  where e.id = p_student and e.role::text = 'student' and p.id = p_parent and p.role::text = 'parent'
  for update of e;
  if not found then return 'lien'; end if;

  if p_granted and p_version is distinct from
    (select b.consent_version::integer from public.ai_budget_control b where b.singleton) then
    return 'version';
  end if;
  if p_granted and public.ai_has_parental_consent(p_student) then return 'ok'; end if;

  update public.ai_parental_consents set revoked_at = now()
  where student_id = p_student and revoked_at is null;
  if p_granted then
    insert into public.ai_parental_consents (student_id, parent_id, version)
    values (p_student, p_parent, p_version);
  end if;
  return 'ok';
end;
$$;

-- 6. Réservation atomique : le verrou sur la ligne centrale met les demandes en file.
--    Le montant est calculé ici, à partir des prix enregistrés, jamais par l'appelant.
create function public.ai_reserve_budget(
  p_agent text, p_model text, p_user uuid, p_input_tokens integer, p_output_tokens integer,
  p_purpose text default 'reponse'
)
returns table (status text, usage_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.ai_budget_control;
  a public.ai_agents;
  m public.ai_models;
  v_amount numeric(14,8);
  v_day timestamptz := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  v_id uuid;
  v_tier public.access_tier;
begin
  select * into c from public.ai_budget_control where singleton for update;
  if not found or not c.paid_enabled then return query select 'arret', null::uuid; return; end if;

  select * into a from public.ai_agents where id = p_agent;
  if not found or not a.enabled then return query select 'agent_inactif', null::uuid; return; end if;

  if a.for_students and p_user is null then
    return query select 'utilisateur_requis', null::uuid; return;
  end if;
  if a.for_students then
    v_tier := public.current_tier(p_user);
    select t.primary_model, t.fallback_model into a.primary_model, a.fallback_model
      from public.ai_tier_models t where t.tier = v_tier;
  end if;

  select * into m from public.ai_models where id = p_model;
  if not found or not m.enabled
    or p_model is distinct from a.primary_model and p_model is distinct from a.fallback_model then
    return query select 'modele_interdit', null::uuid; return;
  end if;
  if a.for_students and not m.minors_verified then
    return query select 'modele_mineurs', null::uuid; return;
  end if;
  if a.for_students and c.parental_consent_required and not public.ai_has_parental_consent(p_user) then
    return query select 'accord_parental', null::uuid; return;
  end if;
  -- Abonnement : l'offre ouvre l'agent, et sa limite de questions par jour s'applique ici,
  -- sous le même verrou que le budget (pas de dépassement par demandes simultanées).
  if a.for_students then
    if v_tier < a.min_tier then
      return query select 'abonnement', null::uuid; return;
    end if;
    -- Une tentative en erreur n'est pas décomptée à l'élève (elle reste comptée dans le budget).
    if p_purpose = 'reponse' and (select count(*) from public.ai_usage u join public.ai_agents g on g.id = u.agent_id
        where u.user_id = p_user and g.for_students and u.purpose = 'reponse'
          and u.status <> 'released' and u.error_code is null and u.created_at >= v_day)
      >= coalesce((select l.ai_questions_per_day from public.tier_limits l where l.tier = v_tier), 0) then
      return query select 'quota_abonnement', null::uuid; return;
    end if;
  end if;

  if p_input_tokens is null or p_output_tokens is null or p_input_tokens < 1 or p_output_tokens < 1
    or p_output_tokens > a.max_output_tokens
    or p_input_tokens::bigint + p_output_tokens > m.context_length then
    return query select 'taille_invalide', null::uuid; return;
  end if;
  if p_input_tokens > m.max_input_tokens then
    return query select 'modele_trop_long', null::uuid; return;
  end if;

  v_amount := ceil(
    (p_input_tokens * m.input_usd_per_m + p_output_tokens * m.output_usd_per_m)
    / 1000000 * c.safety_factor * 100000000
  ) / 100000000;
  if v_amount > c.max_request_usd then
    return query select 'plafond_requete', null::uuid; return;
  end if;

  if v_amount + (select coalesce(sum(coalesce(u.cost_usd, u.reserved_usd)), 0) from public.ai_usage u)
    > c.credit_usd - c.reserve_usd then
    return query select 'budget_global', null::uuid; return;
  end if;
  if v_amount + (select coalesce(sum(coalesce(u.cost_usd, u.reserved_usd)), 0) from public.ai_usage u
      where u.envelope = a.envelope)
    > (select b.cap_usd from public.ai_budgets b where b.envelope = a.envelope) then
    return query select 'budget_enveloppe', null::uuid; return;
  end if;
  if v_amount + (select coalesce(sum(coalesce(u.cost_usd, u.reserved_usd)), 0) from public.ai_usage u
      where u.agent_id = p_agent and u.created_at >= v_day) > a.daily_limit_usd then
    return query select 'budget_agent', null::uuid; return;
  end if;
  if p_user is not null and v_amount + (select coalesce(sum(coalesce(u.cost_usd, u.reserved_usd)), 0)
      from public.ai_usage u where u.user_id = p_user and u.created_at >= v_day) > c.user_daily_usd then
    return query select 'budget_utilisateur', null::uuid; return;
  end if;

  insert into public.ai_usage (agent_id, model_id, envelope, user_id, purpose, reserved_usd)
  values (p_agent, p_model, a.envelope, p_user, p_purpose, v_amount)
  returning id into v_id;
  return query select 'ok', v_id;
end;
$$;

-- 7. Fin de requête. p_billed : 'oui', 'non' ou 'inconnu' (la réservation entière est retenue).
--    Un coût réel supérieur à la réservation coupe toutes les requêtes payantes.
create function public.ai_finish_usage(
  p_usage uuid, p_billed text, p_cost numeric default null,
  p_input_tokens integer default null, p_output_tokens integer default null,
  p_generation text default null, p_error text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.ai_usage;
  v_status text;
  v_cost numeric;
begin
  if p_billed is null or p_billed not in ('oui', 'non', 'inconnu') then
    raise exception 'Facturation invalide.';
  end if;
  perform 1 from public.ai_budget_control where singleton for update;
  select * into u from public.ai_usage where id = p_usage for update;
  if not found or u.status <> 'reserved' then return false; end if;

  if p_billed = 'non' then
    v_status := 'released'; v_cost := 0;
  elsif p_billed = 'oui' and p_cost >= 0 then
    v_status := 'settled'; v_cost := p_cost;
  else
    v_status := 'assumed'; v_cost := u.reserved_usd;
  end if;

  update public.ai_usage set
    status = v_status, cost_usd = v_cost, input_tokens = p_input_tokens, output_tokens = p_output_tokens,
    generation_id = left(p_generation, 120), error_code = left(p_error, 60), finished_at = now()
  where id = p_usage;

  if v_cost > u.reserved_usd then
    update public.ai_budget_control set paid_enabled = false, updated_at = now(),
      stop_reason = 'Coût réel supérieur à l’estimation : vérifier les prix du modèle ' || u.model_id
    where singleton;
  end if;
  return true;
end;
$$;

-- 8. Répartition des enveloppes, sans jamais entamer la réserve.
create function public.ai_set_envelopes(p_pedagogie numeric, p_administration numeric, p_tests numeric)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare c public.ai_budget_control;
begin
  select * into c from public.ai_budget_control where singleton for update;
  if p_pedagogie is null or p_administration is null or p_tests is null
    or least(p_pedagogie, p_administration, p_tests) < 0
    or p_pedagogie + p_administration + p_tests > c.credit_usd - c.reserve_usd then
    return false;
  end if;
  update public.ai_budgets set cap_usd = case envelope
    when 'pedagogie' then p_pedagogie when 'administration' then p_administration else p_tests end
  where envelope in ('pedagogie', 'administration', 'tests');
  return true;
end;
$$;

-- 9. Synthèse pour l'écran d'administration.
create function public.ai_usage_summary()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with u as (
    select *, coalesce(cost_usd, reserved_usd) as montant from public.ai_usage
  )
  select jsonb_build_object(
    'total', (select coalesce(sum(montant), 0) from u),
    'jour', (select coalesce(sum(montant), 0) from u
      where created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'),
    'mois', (select coalesce(sum(montant), 0) from u
      where created_at >= date_trunc('month', now() at time zone 'UTC') at time zone 'UTC'),
    'requetes', (select count(*) from u where status in ('settled', 'assumed')),
    'echecs', (select count(*) from u where error_code is not null),
    'en_cours', (select count(*) from u where status = 'reserved'),
    'enveloppes', (select coalesce(jsonb_object_agg(envelope, t), '{}') from
      (select envelope, sum(montant) t from u group by 1) x),
    'agents', (select coalesce(jsonb_object_agg(agent_id, t), '{}') from
      (select agent_id, sum(montant) t from u group by 1) x),
    'modeles', (select coalesce(jsonb_object_agg(model_id, t), '{}') from
      (select model_id, sum(montant) t from u group by 1) x)
  );
$$;

-- 10. Droits : rien pour les navigateurs. Le serveur lit tout mais ne peut pas
--     écrire directement dans le registre des dépenses ni changer crédit et réserve.
alter table public.ai_budget_control enable row level security;
alter table public.ai_budgets enable row level security;
alter table public.ai_models enable row level security;
alter table public.ai_agents enable row level security;
alter table public.ai_tier_models enable row level security;
alter table public.ai_usage enable row level security;
alter table public.ai_parental_consents enable row level security;

revoke all on table public.ai_tier_models, public.ai_budget_control, public.ai_budgets, public.ai_models, public.ai_agents, public.ai_usage, public.ai_parental_consents
  from public, anon, authenticated, service_role;
grant select on table public.ai_tier_models, public.ai_budget_control, public.ai_budgets, public.ai_models, public.ai_agents, public.ai_usage, public.ai_parental_consents
  to service_role;
grant update (paid_enabled, stop_reason, updated_at) on table public.ai_budget_control to service_role;
grant update (name, enabled, minors_verified, terms_note) on table public.ai_models to service_role;
grant update (primary_model, fallback_model) on table public.ai_tier_models to service_role;
grant update (enabled, primary_model, fallback_model, min_tier, rules) on table public.ai_agents to service_role;

revoke all on function public.ai_reserve_budget(text, text, uuid, integer, integer, text) from public, anon, authenticated;
revoke all on function public.ai_finish_usage(uuid, text, numeric, integer, integer, text, text) from public, anon, authenticated;
revoke all on function public.ai_set_envelopes(numeric, numeric, numeric) from public, anon, authenticated;
revoke all on function public.ai_usage_summary() from public, anon, authenticated;
grant execute on function public.ai_reserve_budget(text, text, uuid, integer, integer, text) to service_role;
grant execute on function public.ai_finish_usage(uuid, text, numeric, integer, integer, text, text) to service_role;
grant execute on function public.ai_set_envelopes(numeric, numeric, numeric) to service_role;
grant execute on function public.ai_usage_summary() to service_role;
revoke all on function public.ai_has_parental_consent(uuid) from public, anon, authenticated;
revoke all on function public.ai_set_parental_consent(uuid, uuid, boolean, integer) from public, anon, authenticated;
grant execute on function public.ai_has_parental_consent(uuid) to service_role;
grant execute on function public.ai_set_parental_consent(uuid, uuid, boolean, integer) to service_role;

commit;
