-- Récompenses étendues et LEI Spécial (abonnements par matière).
-- Nécessite 20261230 (parrainage), 20270105 (classes) et 20270108 (concours). À appliquer AVANT le code.
--
-- Effet immédiat sur l'existant : les demandes de retrait en argent sont FERMÉES (retraits_ouverts = false).
-- Les taux de commission, les prix et les abonnements existants ne changent pas.
-- LEI Spécial est livré sans aucun tarif, sans commission et fermé à la vente.
begin;

-- 1. Règles du parrainage ajoutées. Valeurs par défaut : comportement actuel, sauf les retraits.
alter table public.referral_config
  add column retraits_ouverts boolean not null default false,
  add column max_payout_xof integer check (max_payout_xof > 0),
  add column max_commission_xof integer check (max_commission_xof > 0),
  add column premier_paiement_seulement boolean not null default false;

alter table public.referral_settings drop constraint referral_settings_tier_check;
alter table public.referral_settings
  add constraint referral_settings_tier_check check (tier in ('standard', 'premium', 'special')),
  add column eligible boolean not null default true,
  -- Promotion : remplace le taux normal pendant la période, jamais cumulée.
  add column promo_pct numeric(5, 2) check (promo_pct between 0 and 90),
  add column promo_debut date,
  add column promo_fin date,
  add constraint referral_promo_complete check (
    (promo_pct is null and promo_debut is null and promo_fin is null)
    or (promo_pct is not null and promo_debut is not null and promo_fin >= promo_debut));
insert into public.referral_settings (tier, eligible) values ('special', false);

-- Commissions refusées par la base : sert au suivi des fraudes.
create table public.referral_refus (
  payment_id uuid primary key references public.payments(id) on delete cascade,
  referrer_id uuid not null references public.profiles(id) on delete cascade,
  motif text not null check (motif in ('famille')),
  cree_le timestamptz not null default now()
);

-- 2. Paiement complété par le solde. amount_xof reste la somme réellement encaissée.
alter table public.payments
  alter column plan_id drop not null,
  add column credit_xof integer not null default 0 check (credit_xof >= 0),
  add column special boolean not null default false,
  add constraint payments_objet check (special = (plan_id is null));
alter table public.referral_payouts add column annule_le timestamptz;
create unique index referral_payouts_payment_idx on public.referral_payouts (payment_id) where payment_id is not null;

-- Le solde réservé est consommé une seule fois, quand le paiement réel est confirmé.
create function public.paiement_consommer_credit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.credit_xof > 0 and new.status = 'success' and old.status is distinct from 'success'
    and new.provider in ('saspay', 'jeko') then
    insert into public.referral_payouts (referrer_id, mode, amount_xof, payment_id, created_by)
    values (new.parent_id, 'credit', new.credit_xof, new.id, new.parent_id)
    on conflict (payment_id) where payment_id is not null do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.paiement_consommer_credit() from public, anon, authenticated;
create trigger payments_consommer_credit after update of status on public.payments
for each row execute function public.paiement_consommer_credit();

create or replace function public.referral_balance(p_user uuid)
returns table (waiting_xof bigint, available_xof bigint, paid_xof bigint, reserved_xof bigint, balance_xof bigint)
language sql
stable
security definer
set search_path = pg_catalog, public
as $function$
  with c as (
    select
      coalesce(sum(amount_xof) filter (where status = 'valid' and available_at > now()), 0) as attente,
      coalesce(sum(amount_xof) filter (where status = 'valid' and available_at <= now()), 0) as dispo
    from public.referral_commissions where referrer_id = p_user
  ), p as (
    select coalesce(sum(amount_xof), 0) as verse
    from public.referral_payouts where referrer_id = p_user and annule_le is null
  ), r as (
    select coalesce((select sum(amount_xof) from public.referral_withdrawals
        where referrer_id = p_user and status = 'requested'), 0)
      + coalesce((select sum(credit_xof) from public.payments
        where parent_id = p_user and status = 'pending' and credit_xof > 0), 0) as reserve
  )
  select c.attente, c.dispo, p.verse, r.reserve, c.dispo - p.verse - r.reserve from c, p, r;
$function$;

-- 3. Commission : mêmes contrôles qu'avant, avec offres éligibles, promotion, plafond et premier paiement.
create or replace function public.referral_on_payment_success()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_config public.referral_config;
  v_student public.profiles;
  v_payer public.profiles;
  v_referrer uuid;
  v_referred uuid;
  v_ref public.referrers;
  v_settings public.referral_settings;
  v_tier text;
  v_amount integer;
begin
  if new.status <> 'success' or (tg_op = 'UPDATE' and old.status = 'success') then
    return new;
  end if;
  -- Seuls les encaissements réels comptent (ni test, ni crédit de parrainage)
  if not (new.provider in ('saspay', 'jeko') or new.provider like 'manuel-%') then
    return new;
  end if;
  if coalesce(new.amount_xof, 0) <= 0 then
    return new;
  end if;

  select * into v_config from public.referral_config where singleton;
  if not found or not v_config.enabled then
    return new;
  end if;

  select * into v_payer from public.profiles where id = new.parent_id;
  if new.student_id is not null then
    select * into v_student from public.profiles where id = new.student_id;
  end if;

  v_referrer := coalesce(v_student.referred_by, v_payer.referred_by);
  v_referred := case when v_student.referred_by is not null then v_student.id else v_payer.id end;
  if v_referrer is null then
    return new;
  end if;

  -- Anti-fraude : pas de commission au sein d'une même famille
  if v_referrer in (new.parent_id, coalesce(new.student_id, new.parent_id))
    or v_referrer = v_student.parent_id
    or exists (
      select 1 from public.profiles as r
      where r.id = v_referrer
        and (r.parent_id is not null and r.parent_id in (new.parent_id, coalesce(v_student.parent_id, new.parent_id)))
    )
  then
    insert into public.referral_refus (payment_id, referrer_id, motif) values (new.id, v_referrer, 'famille')
    on conflict (payment_id) do nothing;
    return new;
  end if;

  select * into v_ref from public.referrers where user_id = v_referrer;
  if not found or not v_ref.active then
    return new;
  end if;

  if new.special then v_tier := 'special';
  else select tier into v_tier from public.plans where id = new.plan_id;
  end if;
  select * into v_settings from public.referral_settings where tier = v_tier;
  if not found or not v_settings.eligible then
    return new;
  end if;
  if v_config.premier_paiement_seulement
    and exists (select 1 from public.referral_commissions where referred_id = v_referred and status = 'valid') then
    return new;
  end if;

  if v_ref.custom_pct is not null then
    v_amount := floor(new.amount_xof * v_ref.custom_pct / 100);
  elsif current_date between v_settings.promo_debut and v_settings.promo_fin then
    v_amount := floor(new.amount_xof * v_settings.promo_pct / 100);
  elsif v_settings.commission_fixed_xof > 0 then
    v_amount := least(v_settings.commission_fixed_xof, new.amount_xof);
  else
    v_amount := floor(new.amount_xof * v_settings.commission_pct / 100);
  end if;
  v_amount := least(v_amount, coalesce(v_config.max_commission_xof, v_amount));
  if v_amount <= 0 then
    return new;
  end if;

  insert into public.referral_commissions (payment_id, referrer_id, referred_id, base_xof, amount_xof, available_at)
  values (new.id, v_referrer, v_referred, new.amount_xof, v_amount, now() + make_interval(days => v_config.hold_days))
  on conflict (payment_id) do nothing;
  return new;
end;
$function$;

-- 4. Retraits : interrupteur, plafond, représentant légal exigé et justificatif d'envoi.
create or replace function public.referral_request_withdrawal(p_referrer uuid, p_amount integer)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_ref public.referrers;
  v_config public.referral_config;
  v_solde bigint;
  v_frais integer;
begin
  select * into v_ref from public.referrers where user_id = p_referrer for update;
  if not found or not v_ref.active then return 'REFERRER_NOT_FOUND'; end if;
  select * into v_config from public.referral_config where singleton;
  if not found or not v_config.retraits_ouverts then return 'CLOSED'; end if;
  if not exists (select 1 from public.profiles
    where id = p_referrer and (role::text = 'parent' or parent_id is not null)) then return 'GUARDIAN_REQUIRED'; end if;
  if v_ref.payout_operator is null or v_ref.payout_phone is null or v_ref.payout_name is null then
    return 'NO_ACCOUNT';
  end if;
  if p_amount is null or p_amount < greatest(v_config.min_payout_xof, 1) then return 'BELOW_MINIMUM'; end if;
  if p_amount > v_config.max_payout_xof then return 'ABOVE_MAXIMUM'; end if;
  if exists (select 1 from public.referral_withdrawals where referrer_id = p_referrer and status = 'requested') then
    return 'ALREADY_OPEN';
  end if;
  select balance_xof into v_solde from public.referral_balance(p_referrer);
  if p_amount > v_solde then return 'INSUFFICIENT_BALANCE'; end if;

  v_frais := ceil(p_amount * v_config.withdrawal_fee_pct / 100);
  insert into public.referral_withdrawals
    (referrer_id, amount_xof, fee_pct, fee_xof, net_xof, operator, phone, holder_name)
  values
    (p_referrer, p_amount, v_config.withdrawal_fee_pct, v_frais, p_amount - v_frais,
     v_ref.payout_operator, v_ref.payout_phone, v_ref.payout_name);
  return 'ok';
end;
$function$;

create or replace function public.referral_process_withdrawal(p_id bigint, p_admin uuid, p_paid boolean, p_note text)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_retrait public.referral_withdrawals;
begin
  select * into v_retrait from public.referral_withdrawals where id = p_id for update;
  if not found then return 'NOT_FOUND'; end if;
  if v_retrait.status <> 'requested' then return 'ALREADY_PROCESSED'; end if;
  if p_paid is null or v_retrait.referrer_id = p_admin then return 'FORBIDDEN'; end if;
  if p_paid and char_length(trim(coalesce(p_note, ''))) < 4 then return 'PROOF_REQUIRED'; end if;

  update public.referral_withdrawals
  set status = case when p_paid then 'paid' else 'rejected' end,
      note = nullif(left(p_note, 200), ''),
      processed_by = p_admin,
      processed_at = now()
  where id = p_id;

  if p_paid then
    insert into public.referral_payouts (referrer_id, mode, amount_xof, note, created_by)
    values (v_retrait.referrer_id, 'money', v_retrait.amount_xof,
            'Retrait n°' || p_id || ' · net envoyé ' || v_retrait.net_xof || ' FCFA', p_admin);
  end if;
  return 'ok';
end;
$function$;

-- 5. LEI Spécial : réglages, formules, tarifs et réductions, tous administrables.
create table public.special_config (
  singleton boolean primary key default true check (singleton),
  vente_ouverte boolean not null default false,
  abonnement_general_requis boolean not null default false
);
insert into public.special_config default values;

create table public.special_formules (
  id integer generated always as identity primary key,
  nom text not null unique check (char_length(nom) between 2 and 60),
  duree_jours smallint not null check (duree_jours between 1 and 400),
  seances smallint not null check (seances between 1 and 400),
  minutes smallint not null check (minutes between 10 and 240),
  questions_jour smallint not null check (questions_jour between 1 and 200),
  avantages text check (char_length(avantages) <= 400),
  active boolean not null default true
);

-- Une colonne vide veut dire « toutes ». La ligne la plus précise l'emporte.
create table public.special_tarifs (
  id integer generated always as identity primary key,
  formule_id integer not null references public.special_formules(id) on delete cascade,
  parcours text not null check (parcours in ('scolaire', 'concours')),
  level_id integer references public.levels(id),
  concours_id integer references public.concours(id),
  specialite_id integer,
  subject_id integer references public.subjects(id),
  prix_xof integer not null check (prix_xof between 200 and 1000000 and prix_xof % 5 = 0),
  check (parcours = 'concours' or (concours_id is null and specialite_id is null)),
  check (parcours = 'scolaire' or level_id is null),
  check (specialite_id is null or concours_id is not null),
  foreign key (specialite_id, concours_id) references public.concours_specialites(id, concours_id),
  unique nulls not distinct (formule_id, parcours, level_id, concours_id, specialite_id, subject_id)
);

-- Réduction multimatière (sans dates) ou promotion (avec dates). La plus forte s'applique, sans cumul.
create table public.special_reductions (
  id integer generated always as identity primary key,
  nom text not null unique check (char_length(nom) between 2 and 60),
  parcours text check (parcours in ('scolaire', 'concours')),
  min_matieres smallint not null default 1 check (min_matieres between 1 and 20),
  pct numeric(5, 2) not null check (pct > 0 and pct <= 90),
  debut date,
  fin date check (fin >= debut),
  active boolean not null default true
);

-- Matières d'un concours : seulement après vérification de la source officielle de ce concours.
create table public.concours_matieres (
  id integer generated always as identity primary key,
  concours_id integer not null references public.concours(id) on delete cascade,
  specialite_id integer,
  subject_id integer not null references public.subjects(id),
  foreign key (specialite_id, concours_id) references public.concours_specialites(id, concours_id) on delete cascade,
  unique nulls not distinct (concours_id, specialite_id, subject_id)
);
create function public.concours_matiere_verifiee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.concours c
    where c.id = new.concours_id and c.source_url is not null and c.verifie_le is not null) then
    raise exception 'source_requise: vérifie d''abord la source officielle du concours.';
  end if;
  return new;
end;
$$;
revoke all on function public.concours_matiere_verifiee() from public, anon, authenticated;
create trigger concours_matiere_source before insert or update on public.concours_matieres
for each row execute function public.concours_matiere_verifiee();

-- Agent spécialisé par matière. Sans règle, le tuteur principal assure aussi la matière.
create table public.special_agents (
  subject_id integer primary key references public.subjects(id) on delete cascade,
  agent_id text not null references public.ai_agents(id)
);
create function public.special_verifier_agent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.ai_agents a
    where a.id = new.agent_id and a.department = 'pedagogie' and a.for_students) then
    raise exception 'Agent non autorisé pour une matière.';
  end if;
  return new;
end;
$$;
revoke all on function public.special_verifier_agent() from public, anon, authenticated;
create trigger special_agent_autorise before insert or update on public.special_agents
for each row execute function public.special_verifier_agent();
insert into public.special_agents (subject_id, agent_id)
select s.id, r.agent from public.subjects s join (values
  ('maths', 'newton'), ('pc', 'newton'), ('svt', 'newton'),
  ('francais', 'sofia'), ('philo', 'sofia'), ('anglais', 'hermes'), ('allemand', 'hermes')) r(slug, agent) on r.slug = s.slug;

-- 6. Commandes (prix figé) et abonnements par matière.
create table public.special_commandes (
  payment_id uuid primary key references public.payments(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  parcours text not null check (parcours in ('scolaire', 'concours')),
  level_id integer references public.levels(id),
  concours_id integer references public.concours(id),
  devis jsonb not null,
  total_xof integer not null check (total_xof >= 200),
  annulee_le timestamptz,
  motif text check (char_length(motif) <= 200),
  cree_le timestamptz not null default now()
);
create table public.special_abonnements (
  id bigint generated always as identity primary key,
  payment_id uuid not null references public.special_commandes(payment_id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  parcours text not null,
  level_id integer references public.levels(id),
  concours_id integer references public.concours(id),
  subject_id integer not null references public.subjects(id),
  formule text not null,
  seances smallint not null,
  minutes smallint not null,
  questions_jour smallint not null,
  prix_xof integer not null,
  debut timestamptz not null,
  fin timestamptz not null check (fin > debut),
  annule_le timestamptz,
  unique (payment_id, subject_id)
);
create index special_abonnements_client_idx on public.special_abonnements (client_id, fin);

-- Matières réellement ouvertes à cette personne, d'après sa classe ou son concours en cours.
create function public.special_matieres(p_user uuid, p_parcours text, p_concours integer)
returns setof integer
language sql
stable
security definer
set search_path = ''
as $$
  select ls.subject_id from public.profiles p
    join public.levels l on l.id = p.level_id and l.is_open
    join public.level_subjects ls on ls.level_id = l.id
  where p_parcours = 'scolaire' and p.id = p_user and p.role::text = 'student'
  union
  select m.subject_id from public.parcours_concours pc
    join public.concours c on c.id = pc.concours_id and c.publie
    join public.concours_matieres m on m.concours_id = pc.concours_id
      and (m.specialite_id is null or m.specialite_id = pc.specialite_id)
  where p_parcours = 'concours' and pc.candidat_id = p_user and pc.concours_id = p_concours and pc.actif;
$$;

-- Prix d'une matière : la règle la plus précise. null : pas de tarif, donc pas vendable.
create function public.special_prix(p_user uuid, p_parcours text, p_concours integer, p_subject integer, p_formule integer)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select t.prix_xof from public.special_tarifs t
    join public.special_formules f on f.id = t.formule_id and f.active
  where t.formule_id = p_formule and t.parcours = p_parcours
    and (t.subject_id is null or t.subject_id = p_subject)
    and (t.level_id is null or t.level_id = (select level_id from public.profiles where id = p_user))
    and (t.concours_id is null or t.concours_id = p_concours)
    and (t.specialite_id is null or t.specialite_id = (select specialite_id from public.parcours_concours
      where candidat_id = p_user and concours_id = p_concours and actif))
  order by (t.specialite_id is not null) desc, (t.concours_id is not null or t.level_id is not null) desc,
    (t.subject_id is not null) desc
  limit 1;
$$;

-- Ce que cette personne peut réellement composer : matière ouverte, formule active et tarif défini.
create function public.special_catalogue(p_user uuid, p_parcours text, p_concours integer)
returns table (subject_id integer, matiere text, formule_id integer, formule text, duree_jours smallint, seances smallint,
  minutes smallint, questions_jour smallint, avantages text, prix_xof integer)
language sql
stable
security definer
set search_path = ''
as $$
  select * from (
    select s.id, s.name, f.id, f.nom, f.duree_jours, f.seances, f.minutes, f.questions_jour, f.avantages,
      public.special_prix(p_user, p_parcours, p_concours, s.id, f.id) prix
    from public.special_matieres(p_user, p_parcours, p_concours) m
      join public.subjects s on s.id = m
      cross join public.special_formules f
    where f.active
  ) x where x.prix is not null
  order by 2, 5, 3;
$$;

-- Devis calculé par la base. p_lignes : [{"matiere": 1, "formule": 2}, …]. Aucun prix n'est lu en entrée.
create function public.special_devis(p_user uuid, p_parcours text, p_concours integer, p_lignes jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_lignes jsonb;
  v_nb integer;
  v_total bigint;
  v_sous_total bigint;
  v_reduction record;
begin
  if p_parcours is null or p_parcours not in ('scolaire', 'concours') or jsonb_typeof(p_lignes) is distinct from 'array'
    or jsonb_array_length(p_lignes) not between 1 and 20
    or exists (select 1 from jsonb_array_elements(p_lignes) l
      where coalesce(l->>'matiere', '') !~ '^[0-9]{1,6}$' or coalesce(l->>'formule', '') !~ '^[0-9]{1,6}$')
    or (select count(distinct (l->>'matiere')::integer) from jsonb_array_elements(p_lignes) l) <> jsonb_array_length(p_lignes)
  then return jsonb_build_object('erreur', 'invalide'); end if;

  select count(*), sum(x.prix), jsonb_agg(jsonb_build_object(
      'matiere', x.matiere, 'nom', x.nom, 'formule_id', x.formule_id, 'formule', x.formule, 'duree_jours', x.duree_jours,
      'seances', x.seances, 'minutes', x.minutes, 'questions_jour', x.questions_jour, 'prix_xof', x.prix) order by x.nom)
    into v_nb, v_sous_total, v_lignes
  from (
    select s.id matiere, s.name nom, f.id formule_id, f.nom formule, f.duree_jours, f.seances, f.minutes, f.questions_jour,
      public.special_prix(p_user, p_parcours, p_concours, s.id, f.id) prix
    from jsonb_array_elements(p_lignes) l
      join public.subjects s on s.id = (l->>'matiere')::integer
      join public.special_formules f on f.id = (l->>'formule')::integer and f.active
    where s.id in (select public.special_matieres(p_user, p_parcours, p_concours))
  ) x where x.prix is not null;
  if v_nb <> jsonb_array_length(p_lignes) then return jsonb_build_object('erreur', 'indisponible'); end if;

  select r.nom, r.pct into v_reduction from public.special_reductions r
  where r.active and r.min_matieres <= v_nb and (r.parcours is null or r.parcours = p_parcours)
    and (r.debut is null or r.debut <= current_date) and (r.fin is null or r.fin >= current_date)
  order by r.pct desc, r.id limit 1;
  -- Arrondi au multiple de 5 supérieur ; 200 FCFA est le minimum accepté à l'encaissement.
  v_total := greatest(200, ceil(v_sous_total * (100 - coalesce(v_reduction.pct, 0)) / 100 / 5) * 5);
  return jsonb_build_object('lignes', v_lignes, 'sous_total_xof', v_sous_total,
    'reduction', v_reduction.nom, 'reduction_pct', coalesce(v_reduction.pct, 0), 'total_xof', v_total);
end;
$$;

-- Active les matières payées. Une matière déjà active est prolongée à la suite, jamais facturée en double.
create function public.special_activer(p_payment uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_commande public.special_commandes;
  v_statut text;
  v_ligne jsonb;
  v_debut timestamptz;
begin
  select status::text into v_statut from public.payments where id = p_payment and special for update;
  if not found then return 'introuvable'; end if;
  if v_statut = 'success' then return 'deja_active'; end if;
  select * into v_commande from public.special_commandes where payment_id = p_payment;
  if not found then return 'introuvable'; end if;
  perform 1 from public.profiles where id = v_commande.client_id for no key update;

  for v_ligne in select * from jsonb_array_elements(v_commande.devis->'lignes') loop
    select greatest(now(), max(a.fin)) into v_debut from public.special_abonnements a
    where a.client_id = v_commande.client_id and a.parcours = v_commande.parcours
      and a.level_id is not distinct from v_commande.level_id and a.concours_id is not distinct from v_commande.concours_id
      and a.subject_id = (v_ligne->>'matiere')::integer and a.annule_le is null;
    insert into public.special_abonnements (payment_id, client_id, parcours, level_id, concours_id, subject_id,
      formule, seances, minutes, questions_jour, prix_xof, debut, fin)
    values (p_payment, v_commande.client_id, v_commande.parcours, v_commande.level_id, v_commande.concours_id,
      (v_ligne->>'matiere')::integer, v_ligne->>'formule', (v_ligne->>'seances')::smallint, (v_ligne->>'minutes')::smallint,
      (v_ligne->>'questions_jour')::smallint, (v_ligne->>'prix_xof')::integer,
      v_debut, v_debut + make_interval(days => (v_ligne->>'duree_jours')::integer));
  end loop;
  update public.payments set status = 'success', paid_at = now() where id = p_payment;
  return 'active';
end;
$$;

-- Part du solde utilisable pour compléter un paiement : il reste toujours au moins 200 FCFA à encaisser.
create function public.credit_partiel(p_solde bigint, p_montant integer)
returns integer
language sql
immutable
set search_path = ''
as $$ select greatest(0, floor(least(p_solde, p_montant - 200) / 5.0) * 5)::integer $$;

-- Crée la commande. p_total_vu : montant affiché au client ; s'il a changé, rien n'est créé.
create function public.special_commander(p_user uuid, p_parcours text, p_concours integer, p_lignes jsonb,
  p_total_vu integer, p_utiliser_solde boolean, p_provider text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_config public.special_config;
  v_devis jsonb;
  v_total integer;
  v_solde bigint := 0;
  v_credit integer := 0;
  v_paiement uuid;
begin
  perform 1 from public.profiles where id = p_user and role::text in ('student', 'parent') for no key update;
  if not found then return jsonb_build_object('erreur', 'compte'); end if;
  select * into v_config from public.special_config where singleton;
  if not found or not v_config.vente_ouverte then return jsonb_build_object('erreur', 'ferme'); end if;
  if v_config.abonnement_general_requis and public.current_tier(p_user)::text = 'gratuit' then
    return jsonb_build_object('erreur', 'general_requis');
  end if;
  v_devis := public.special_devis(p_user, p_parcours, p_concours, p_lignes);
  if v_devis ? 'erreur' then return v_devis; end if;
  v_total := (v_devis->>'total_xof')::integer;
  if v_total is distinct from p_total_vu then return jsonb_build_object('erreur', 'prix_change'); end if;

  if p_utiliser_solde then
    perform 1 from public.referrers where user_id = p_user and active for update;
    if found then select balance_xof into v_solde from public.referral_balance(p_user); end if;
    v_credit := case when v_solde >= v_total then v_total else public.credit_partiel(v_solde, v_total) end;
  end if;
  if v_credit < v_total and coalesce(p_provider, '') not in ('saspay', 'saspay_sandbox') then
    return jsonb_build_object('erreur', 'paiement');
  end if;

  insert into public.payments (parent_id, student_id, plan_id, special, provider, provider_ref, payment_method, amount_xof, credit_xof, status)
  select p_user, null, null, true,
    case when v_credit = v_total then 'parrainage' else p_provider end,
    case when v_credit = v_total then 'parrainage:' || gen_random_uuid() end,
    case when v_credit = v_total then 'parrainage' else 'saspay_checkout' end,
    case when v_credit = v_total then v_total else v_total - v_credit end,
    case when v_credit = v_total then 0 else v_credit end, 'pending'
  returning id into v_paiement;
  insert into public.special_commandes (payment_id, client_id, parcours, level_id, concours_id, devis, total_xof)
  values (v_paiement, p_user, p_parcours,
    case when p_parcours = 'scolaire' then (select level_id from public.profiles where id = p_user) end,
    case when p_parcours = 'concours' then p_concours end, v_devis, v_total);

  if v_credit = v_total then
    insert into public.referral_payouts (referrer_id, mode, amount_xof, payment_id, created_by)
    values (p_user, 'credit', v_total, v_paiement, p_user);
    if public.special_activer(v_paiement) <> 'active' then raise exception 'SPECIAL_ACTIVATION_FAILED'; end if;
    return jsonb_build_object('statut', 'active', 'paiement', v_paiement);
  end if;
  return jsonb_build_object('statut', 'a_payer', 'paiement', v_paiement, 'montant', v_total - v_credit);
end;
$$;

-- Abonnement général complété par le solde. p_montant est calculé par le serveur.
create function public.paiement_general_creer(p_payeur uuid, p_student uuid, p_plan integer, p_montant integer,
  p_utiliser_solde boolean, p_provider text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_solde bigint := 0;
  v_credit integer := 0;
  v_paiement uuid;
begin
  if p_montant < 200 or p_provider not in ('saspay', 'saspay_sandbox')
    or not exists (select 1 from public.plans where id = p_plan and active and p_montant <= price_xof) then
    raise exception 'PAIEMENT_INVALIDE';
  end if;
  if p_utiliser_solde then
    perform 1 from public.referrers where user_id = p_payeur and active for update;
    if found then select balance_xof into v_solde from public.referral_balance(p_payeur); end if;
    v_credit := public.credit_partiel(v_solde, p_montant);
  end if;
  insert into public.payments (parent_id, student_id, plan_id, payment_method, provider, amount_xof, credit_xof, status)
  values (p_payeur, p_student, p_plan, 'saspay_checkout', p_provider, p_montant - v_credit, v_credit, 'pending')
  returning id into v_paiement;
  return jsonb_build_object('paiement', v_paiement, 'montant', p_montant - v_credit);
end;
$$;

-- Remboursement constaté par l'administrateur : droits retirés, commission annulée, solde rendu.
create function public.special_annuler(p_payment uuid, p_motif text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.payments where id = p_payment and special and status::text = 'success' for update;
  if not found then return 'introuvable'; end if;
  if char_length(trim(coalesce(p_motif, ''))) < 4 then return 'motif'; end if;
  update public.special_commandes set annulee_le = now(), motif = left(trim(p_motif), 200)
  where payment_id = p_payment and annulee_le is null;
  if not found then return 'deja_annulee'; end if;
  update public.special_abonnements set annule_le = now() where payment_id = p_payment;
  update public.referral_commissions set status = 'cancelled' where payment_id = p_payment;
  update public.referral_payouts set annule_le = now() where payment_id = p_payment;
  return 'ok';
end;
$$;

-- Droits en cours, avec l'agent attribué. L'expiration est automatique et n'efface rien.
create function public.special_droits(p_user uuid)
returns table (id bigint, parcours text, concours text, subject_id integer, matiere text, formule text, seances smallint,
  minutes smallint, questions_jour smallint, debut timestamptz, fin timestamptz, etat text, agent text, agent_role text, agent_couleur text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.parcours, c.nom, s.id, s.name, a.formule, a.seances, a.minutes, a.questions_jour, a.debut, a.fin,
    case when a.annule_le is not null then 'annule' when a.fin <= now() then 'expire'
      when a.debut > now() then 'a_venir' else 'actif' end,
    g.name, g.role_title, g.color
  from public.special_abonnements a
    join public.subjects s on s.id = a.subject_id
    left join public.concours c on c.id = a.concours_id
    left join public.special_agents sa on sa.subject_id = a.subject_id
    join public.ai_agents g on g.id = coalesce(sa.agent_id, c.agent_id, 'athena')
  where a.client_id = p_user
  order by a.fin desc, s.name;
$$;

-- 7. Confirmation du paiement : identique à 20261227, avec la branche LEI Spécial.
create or replace function public.process_saspay_payment_webhook(
  p_provider_ref text,
  p_payment_id uuid,
  p_amount_xof bigint,
  p_status text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_payment public.payments%rowtype;
  v_status text;
  v_activation text;
  v_event_status text := upper(coalesce(p_status, ''));
begin
  if nullif(p_provider_ref, '') is null
    or p_payment_id is null
    or p_amount_xof is null
    or p_amount_xof <= 0
    or v_event_status not in ('SUCCESS', 'FAILED') then
    return 'ignored';
  end if;

  select payment.* into v_payment
  from public.payments as payment
  where payment.id = p_payment_id
    and payment.provider = 'saspay'
  for update;

  if not found or v_payment.amount_xof::bigint <> p_amount_xof then
    return 'ignored';
  end if;
  if v_payment.provider_ref is not null
    and v_payment.provider_ref <> p_provider_ref then
    return 'ignored';
  end if;
  if v_payment.status = 'success' then
    return case when v_event_status = 'SUCCESS' then 'already_processed' else 'ignored' end;
  end if;
  if v_payment.status = 'failed' then
    if v_event_status = 'FAILED' then
      return 'already_processed';
    end if;
    -- A late confirmed success can follow a local timeout or stale failure.
    update public.payments
    set status = 'pending', provider_ref = p_provider_ref
    where id = p_payment_id;
    v_payment.status := 'pending';
    v_payment.provider_ref := p_provider_ref;
  end if;
  if v_payment.status <> 'pending' then
    return 'ignored';
  end if;

  update public.payments
  set provider_ref = p_provider_ref
  where id = p_payment_id and provider_ref is null;

  if v_event_status = 'FAILED' then
    update public.payments set status = 'failed' where id = p_payment_id;
    return 'processed';
  end if;

  if v_payment.special then
    select public.special_activer(p_payment_id) into v_activation;
  elsif v_payment.student_id is not null then
    select public.activate_subscription_for_student(p_payment_id, v_payment.student_id)
      into v_activation;
  else
    select public.activate_subscription(p_payment_id)::text into v_activation;
  end if;

  select payment.status into v_status
  from public.payments as payment
  where payment.id = p_payment_id;

  if v_status = 'success' then
    return 'processed';
  end if;
  raise exception 'SASPAY_PAYMENT_ACTIVATION_FAILED';
end;
$function$;

-- 8. Accès : serveur uniquement. Les soldes, commandes et droits ne s'écrivent que par les fonctions.
do $$
declare t text;
begin
  foreach t in array array['referral_refus', 'special_config', 'special_formules', 'special_tarifs', 'special_reductions',
    'concours_matieres', 'special_agents', 'special_commandes', 'special_abonnements'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated, service_role', t);
    execute format('grant select on table public.%I to service_role', t);
  end loop;
end;
$$;
grant update on table public.special_config to service_role;
grant insert, update, delete on table public.special_formules, public.special_tarifs, public.special_reductions,
  public.concours_matieres, public.special_agents to service_role;

revoke all on function public.special_matieres(uuid, text, integer), public.special_prix(uuid, text, integer, integer, integer),
  public.special_catalogue(uuid, text, integer),
  public.special_devis(uuid, text, integer, jsonb), public.special_activer(uuid), public.credit_partiel(bigint, integer),
  public.special_commander(uuid, text, integer, jsonb, integer, boolean, text),
  public.paiement_general_creer(uuid, uuid, integer, integer, boolean, text),
  public.special_annuler(uuid, text), public.special_droits(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.special_matieres(uuid, text, integer), public.special_prix(uuid, text, integer, integer, integer),
  public.special_catalogue(uuid, text, integer), public.special_devis(uuid, text, integer, jsonb),
  public.special_commander(uuid, text, integer, jsonb, integer, boolean, text),
  public.paiement_general_creer(uuid, uuid, integer, integer, boolean, text),
  public.special_annuler(uuid, text), public.special_droits(uuid)
  to service_role;

commit;
