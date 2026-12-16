-- LEI Spécial : pour chaque matière, Gratuit, Standard ou Premium.
-- Gratuit : le compte gratuit, sans paiement ni ligne en base. Standard et Premium : une semaine ou un mois.
-- Prix par matière : Standard 530 et 1 570 FCFA (20270126), Premium 930 et 2 570 FCFA, frais compris. La vente reste fermée.
-- Nécessite 20270125 et 20270126. À appliquer avant la mise en ligne du code.
begin;

alter table public.special_formules add column niveau text not null default 'standard' check (niveau in ('standard', 'premium'));
update public.special_formules set nom = 'Standard, 1 semaine', questions_jour = 10, avantages = 'Cours et fiches Standard, quiz, examens blancs, cours du jour et téléchargements de la matière.'
  where nom = 'Spécial hebdomadaire';
update public.special_formules set nom = 'Standard, 1 mois', questions_jour = 10, avantages = 'Cours et fiches Standard, quiz, examens blancs, cours du jour et téléchargements de la matière.'
  where nom = 'Spécial mensuel';
insert into public.special_formules (nom, niveau, duree_jours, seances, minutes, questions_jour, avantages)
select x.nom, 'premium', x.duree, x.seances, 45, 20,
  'Tout le Standard, plus les contenus et sujets Premium de la matière, et des explications plus complètes pendant les cours.'
from (values ('Premium, 1 semaine', 7, 3), ('Premium, 1 mois', 30, 12)) x(nom, duree, seances);
insert into public.special_tarifs (formule_id, parcours, prix_xof)
select f.id, 'scolaire', x.prix from (values ('Premium, 1 semaine', 930), ('Premium, 1 mois', 2570)) x(nom, prix)
  join public.special_formules f on f.nom = x.nom;

-- Le niveau suit la formule du catalogue au devis, puis à l'abonnement.
drop function public.special_catalogue(uuid, text, integer);
create function public.special_catalogue(p_user uuid, p_parcours text, p_concours integer)
returns table (subject_id integer, matiere text, formule_id integer, formule text, duree_jours smallint, seances smallint,
  minutes smallint, questions_jour smallint, avantages text, prix_xof integer, niveau text)
language sql
stable
security definer
set search_path = ''
as $$
  select * from (
    select s.id, s.name, f.id, f.nom, f.duree_jours, f.seances, f.minutes, f.questions_jour, f.avantages,
      public.special_prix(p_user, p_parcours, p_concours, s.id, f.id) prix, f.niveau
    from public.special_matieres(p_user, p_parcours, p_concours) m
      join public.subjects s on s.id = m
      cross join public.special_formules f
    where f.active
  ) x where x.prix is not null
  order by 2, 5, 3;
$$;

create or replace function public.special_devis(p_user uuid, p_parcours text, p_concours integer, p_lignes jsonb)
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
      'matiere', x.matiere, 'nom', x.nom, 'formule_id', x.formule_id, 'formule', x.formule, 'niveau', x.niveau, 'duree_jours', x.duree_jours,
      'seances', x.seances, 'minutes', x.minutes, 'questions_jour', x.questions_jour, 'prix_xof', x.prix) order by x.nom)
    into v_nb, v_sous_total, v_lignes
  from (
    select s.id matiere, s.name nom, f.id formule_id, f.nom formule, f.niveau, f.duree_jours, f.seances, f.minutes, f.questions_jour,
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

create or replace function public.special_activer(p_payment uuid)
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
  v_niveau text;
  v_duree interval;
begin
  select status::text into v_statut from public.payments where id = p_payment and special for update;
  if not found then return 'introuvable'; end if;
  if v_statut = 'success' then return 'deja_active'; end if;
  select * into v_commande from public.special_commandes where payment_id = p_payment;
  if not found then return 'introuvable'; end if;
  perform 1 from public.profiles where id = v_commande.client_id for no key update;

  for v_ligne in select * from jsonb_array_elements(v_commande.devis->'lignes') loop
    -- Une commande créée avant les niveaux ouvrait toute la matière.
    v_niveau := coalesce(v_ligne->>'niveau', 'premium');
    v_duree := make_interval(days => (v_ligne->>'duree_jours')::integer);
    select greatest(now(), max(a.fin)) into v_debut from public.special_abonnements a
    where a.client_id = v_commande.client_id and a.parcours = v_commande.parcours
      and a.level_id is not distinct from v_commande.level_id and a.concours_id is not distinct from v_commande.concours_id
      and a.subject_id = (v_ligne->>'matiere')::integer and a.annule_le is null
      and (v_niveau = 'standard' or a.niveau = 'premium');
    -- Premium commence tout de suite. Les jours Standard restants ne sont pas perdus : ils reprennent après.
    if v_niveau = 'premium' then
      update public.special_abonnements a set fin = a.fin + v_duree, debut = case when a.debut > now() then a.debut + v_duree else a.debut end
      where a.client_id = v_commande.client_id and a.parcours = v_commande.parcours
        and a.level_id is not distinct from v_commande.level_id and a.concours_id is not distinct from v_commande.concours_id
        and a.subject_id = (v_ligne->>'matiere')::integer and a.annule_le is null and a.niveau = 'standard' and a.fin > now();
    end if;
    insert into public.special_abonnements (payment_id, client_id, parcours, level_id, concours_id, subject_id,
      formule, seances, minutes, questions_jour, prix_xof, debut, fin, niveau)
    values (p_payment, v_commande.client_id, v_commande.parcours, v_commande.level_id, v_commande.concours_id,
      (v_ligne->>'matiere')::integer, v_ligne->>'formule', (v_ligne->>'seances')::smallint, (v_ligne->>'minutes')::smallint,
      (v_ligne->>'questions_jour')::smallint, (v_ligne->>'prix_xof')::integer,
      v_debut, v_debut + v_duree, v_niveau);
  end loop;
  update public.payments set status = 'success', paid_at = now() where id = p_payment;
  return 'active';
end;
$$;

drop function public.special_droits(uuid);
create function public.special_droits(p_user uuid)
returns table (id bigint, parcours text, concours text, subject_id integer, matiere text, formule text, seances smallint,
  minutes smallint, questions_jour smallint, debut timestamptz, fin timestamptz, etat text, agent text, agent_role text, agent_couleur text, niveau text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.parcours, c.nom, s.id, s.name, a.formule, a.seances, a.minutes, a.questions_jour, a.debut, a.fin,
    case when a.annule_le is not null then 'annule' when a.fin <= now() then 'expire'
      when a.debut > now() then 'a_venir' else 'actif' end,
    g.name, g.role_title, g.color, a.niveau
  from public.special_abonnements a
    join public.subjects s on s.id = a.subject_id
    left join public.concours c on c.id = a.concours_id
    left join public.special_agents sa on sa.subject_id = a.subject_id
    join public.ai_agents g on g.id = coalesce(sa.agent_id, c.agent_id, 'athena')
  where a.client_id = p_user
  order by a.fin desc, s.name;
$$;

create or replace function public.special_tarifs_classe_apercu()
returns jsonb
language sql stable security definer set search_path = '' as $$
  -- Un seul résultat JSON évite la limite de lignes de l'API pour toutes les classes.
  select coalesce(jsonb_agg(jsonb_build_object('level_id', ls.level_id, 'subject_id', ls.subject_id,
    'formule_id', f.id, 'formule', f.nom, 'niveau', f.niveau, 'duree_jours', f.duree_jours, 'questions_jour', f.questions_jour, 'prix_xof', t.prix_xof)
    order by ls.level_id, f.duree_jours, f.id, ls.subject_id), '[]'::jsonb)
  from public.level_subjects ls join public.levels l on l.id = ls.level_id and l.is_open
  cross join public.special_formules f
  cross join lateral (
    select x.prix_xof from public.special_tarifs x
    where x.formule_id = f.id and x.parcours = 'scolaire' and x.concours_id is null and x.specialite_id is null
      and (x.subject_id is null or x.subject_id = ls.subject_id) and (x.level_id is null or x.level_id = ls.level_id)
    order by (x.level_id is not null) desc, (x.subject_id is not null) desc limit 1
  ) t
  where f.active;
$$;

-- Classements et examens : « premium » liste les matières payées en Premium.
create or replace function public.classe_liste(p_level integer default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nom', coalesce(p.full_name, 'Élève'), 'niveau', p.level_id,
      'classe', l.name, 'offre', public.current_tier(p.id), 'actives', x.actives, 'premium', x.premium, 'matieres', x.matieres,
      'choisies', coalesce((select to_jsonb(i.matieres) from public.inscription_choix i where i.student_id = p.id), '[]'::jsonb))
      order by p.full_name, p.id), '[]'::jsonb)
  from public.profiles p
    join public.levels l on l.id = p.level_id
    cross join lateral (
      select coalesce(jsonb_agg(distinct a.subject_id) filter (where now() < a.fin), '[]'::jsonb) actives,
        coalesce(jsonb_agg(distinct a.subject_id) filter (where now() < a.fin and a.niveau = 'premium'), '[]'::jsonb) premium,
        coalesce(jsonb_agg(distinct s.name), '[]'::jsonb) matieres
      from public.special_abonnements a join public.subjects s on s.id = a.subject_id
      where a.client_id = p.id and a.parcours = 'scolaire' and a.annule_le is null and a.debut <= now()
    ) x
  where p.role::text = 'student' and (p_level is null or p.level_id = p_level);
$$;

revoke all on function public.special_catalogue(uuid, text, integer), public.special_droits(uuid) from public, anon, authenticated;
grant execute on function public.special_catalogue(uuid, text, integer), public.special_droits(uuid) to service_role;
notify pgrst, 'reload schema';

commit;
