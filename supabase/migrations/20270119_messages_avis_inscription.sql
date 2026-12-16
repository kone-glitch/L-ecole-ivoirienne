-- À appliquer après 20270118 : boîte de messages, avis facultatifs, inscription générale ou par matière,
-- mission de l'agent selon l'abonnement. Aucun tarif n'est créé ni modifié, aucune donnée n'est supprimée.
begin;

-- 1. Boîte de messages de chaque compte. Les messages du tuteur restent dans la table « messages ».
create table public.boite_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- Un même événement ne crée qu'un message par personne.
  cle text not null,
  titre text not null check (char_length(titre) between 1 and 200),
  texte text not null default '' check (char_length(texte) <= 2000),
  lien text check (lien ~ '^/[a-z]'),
  created_at timestamptz not null default now(),
  lu_le timestamptz,
  unique (user_id, cle)
);
create index boite_messages_recents_idx on public.boite_messages (user_id, created_at desc);
alter table public.boite_messages enable row level security;
revoke all on table public.boite_messages from public, anon, authenticated;
grant select, insert, update, delete on table public.boite_messages to service_role;

-- Dépose les nouveautés de l'élève, ou de ses enfants pour un parent, puis rend le nombre de messages non lus.
-- Un élève n'est averti que des sujets ouverts à son abonnement et à sa matière.
create function public.messages_non_lus(p_user uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare e record;
begin
  for e in select p.id, p.level_id, p.id <> p_user as enfant, split_part(coalesce(p.full_name, 'Votre enfant'), ' ', 1) as prenom, p.full_name
    from public.profiles p where p.role::text = 'student' and p.level_id is not null and (p.id = p_user or p.parent_id = p_user)
  loop
    insert into public.boite_messages (user_id, cle, titre, texte, lien)
    select p_user, 'examen:' || z.id || ':' || extract(epoch from z.ouvre_le)::bigint || ':' || e.id,
      case when z.giga then 'Giga examen : ' else 'Examen blanc : ' end || z.title,
      concat_ws(E'\n', case when e.enfant then 'Pour ' || e.full_name || '.' end, z.communique,
        'Du ' || to_char(z.ouvre_le at time zone 'Africa/Abidjan', 'DD/MM/YYYY à HH24:MI')
        || ' au ' || to_char(z.ferme_le at time zone 'Africa/Abidjan', 'DD/MM/YYYY à HH24:MI') || '.'),
      case when e.enfant then '/parent/resultats?enfant=' || e.id else '/eleve/examens/' || z.id end
    from public.quiz z
    where z.published and z.duree_minutes is not null and z.ferme_le > now() and z.level_id = e.level_id
      and public.examen_autorise(e.id, z.subject_id, z.offre)
    on conflict (user_id, cle) do nothing;

    if not e.enfant then
      insert into public.boite_messages (user_id, cle, titre, texte, lien)
      select p_user, 'quiz:' || z.id, 'Nouveau quiz : ' || z.title, 'Matière : ' || s.name || '.', '/eleve/quiz/' || z.id
      from public.quiz z join public.subjects s on s.id = z.subject_id
      where z.published and z.duree_minutes is null and z.updated_at > now() - interval '14 days' and z.level_id = e.level_id
        and public.examen_autorise(e.id, z.subject_id, z.offre)
        and not exists (select 1 from public.quiz_attempts a where a.quiz_id = z.id and a.student_id = e.id)
      on conflict (user_id, cle) do nothing;
    end if;

    -- Seulement après la fermeture de l'examen, ou l'envoi des notes pour un giga examen.
    insert into public.boite_messages (user_id, cle, titre, texte, lien, created_at)
    select p_user, 'resultat:' || a.id, 'Résultat disponible : ' || coalesce(a.quiz_title, 'Examen blanc'),
      case when e.enfant then 'La note de ' || e.full_name || ' est dans son carnet de notes.' else 'Ta note et ton rang sont arrivés.' end,
      case when e.enfant then '/parent/resultats?enfant=' || e.id else '/eleve/quiz/resultat/' || a.id end, a.visible_le
    from public.quiz_attempts a
    where a.student_id = e.id and a.examen and a.visible_le <= now() and a.visible_le > now() - interval '60 days'
    on conflict (user_id, cle) do nothing;

    insert into public.boite_messages (user_id, cle, titre, texte, lien, created_at)
    select p_user, 'recompense:' || r.id,
      case when e.enfant then e.prenom || ' a fini premier du classement' else 'Bravo, tu as fini premier du classement !' end,
      'Cadeau : ' || r.jours || ' jour(s) de l’offre ' || case when r.offre::text = 'premium' then 'Premium' else 'Standard' end
        || ', jusqu’au ' || to_char(r.fin at time zone 'Africa/Abidjan', 'DD/MM/YYYY') || '.',
      case when e.enfant then '/parent' else '/eleve/classement' end, r.periode_fin
    from public.classement_recompenses r where r.student_id = e.id
    on conflict (user_id, cle) do nothing;
  end loop;
  return (select count(*) from public.boite_messages b where b.user_id = p_user and b.lu_le is null);
end;
$$;

-- Message écrit par l'administration. Une matière : seulement les élèves qui la suivent.
create function public.messages_envoyer(p_titre text, p_texte text, p_public text, p_level integer, p_subject integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cle text := 'admin:' || gen_random_uuid();
  v_nb integer;
begin
  if p_public is null or p_public not in ('tous', 'eleves', 'parents') then raise exception 'Destinataires invalides.'; end if;
  with eleves as (
    select p.id, p.parent_id from public.profiles p
    where p.role::text = 'student' and (p_level is null or p.level_id = p_level)
      and (p_subject is null or public.examen_autorise(p.id, p_subject))
  ), cibles as (
    select id from eleves where p_public in ('tous', 'eleves')
    union select parent_id from eleves where parent_id is not null and p_public in ('tous', 'parents')
    union select p.id from public.profiles p
      where p.role::text = 'parent' and p_level is null and p_subject is null and p_public in ('tous', 'parents')
  )
  insert into public.boite_messages (user_id, cle, titre, texte)
  select id, v_cle, trim(p_titre), trim(p_texte) from cibles;
  get diagnostics v_nb = row_count;
  return v_nb;
end;
$$;

-- 2. Avis : la note et le commentaire sont chacun facultatifs, mais un avis vide est refusé.
alter table public.site_reviews alter column rating drop not null, alter column message drop not null;
alter table public.site_reviews drop constraint if exists site_reviews_message_check;
alter table public.site_reviews
  add constraint site_reviews_message_check check (message is null or char_length(btrim(message)) between 2 and 2000),
  add constraint site_reviews_rempli check (num_nonnulls(rating, message) > 0);
-- La moyenne ne compte que les avis qui portent une note.
create or replace function public.admin_site_review_stats()
returns table (total_stars bigint, review_count bigint)
language sql
stable
as $$
  select coalesce(sum(rating), 0)::bigint, count(rating)::bigint
  from public.site_reviews;
$$;

-- 3. Inscription : toutes les classes et séries sont proposées.
insert into public.levels (id, code, name, cycle, exam, is_open, position) overriding system value
select (select coalesce(max(id), 0) from public.levels) + row_number() over (order by x.position, x.code), x.code, x.name, 'lycee', 'AUCUN'::public.exam_type, true, x.position
from (values ('2NDE_A', 'Seconde A', 61), ('2NDE_C', 'Seconde C', 62),
  ('1ERE_A', 'Première A', 71), ('1ERE_C', 'Première C', 72), ('1ERE_D', 'Première D', 73)) x(code, name, position)
where not exists (select 1 from public.levels l where l.code = x.code);
update public.levels set is_open = true where not is_open;

insert into public.subjects (id, slug, name) overriding system value
select (select coalesce(max(id), 0) from public.subjects) + row_number() over (order by x.slug), x.slug, x.name
from (values ('allemand', 'Allemand'), ('espagnol', 'Espagnol'), ('edhc', 'EDHC')) x(slug, name)
where not exists (select 1 from public.subjects s where lower(s.slug) = x.slug or lower(s.name) = lower(x.name));

insert into public.special_agents (subject_id, agent_id)
select s.id, 'hermes' from public.subjects s
where s.slug in ('allemand', 'espagnol') and not exists (select 1 from public.special_agents a where a.subject_id = s.id);

-- Matières proposées par classe, seulement là où rien n'est encore réglé.
insert into public.level_subjects (level_id, subject_id, coefficient)
select l.id, s.id, 1 from public.levels l cross join public.subjects s
where not exists (select 1 from public.level_subjects x where x.level_id = l.id)
  and (s.slug in ('maths', 'francais', 'hg', 'edhc')
    or s.slug in ('anglais', 'pc', 'svt') and l.cycle <> 'primaire'
    or s.slug in ('allemand', 'espagnol') and l.cycle <> 'primaire' and l.code not in ('6EME', '5EME')
    or s.slug = 'philo' and l.cycle = 'lycee' and l.code not like '2NDE%');

-- Prix des matières d'une classe, avant la création du compte. Même règle que special_prix ; vide si la vente est fermée.
create function public.special_tarifs_classe(p_level integer)
returns table (subject_id integer, formule_id integer, formule text, duree_jours smallint, prix_xof integer)
language sql
stable
security definer
set search_path = ''
as $$
  select ls.subject_id, f.id, f.nom, f.duree_jours, t.prix_xof
  from public.level_subjects ls
    cross join public.special_formules f
    cross join lateral (
      select x.prix_xof from public.special_tarifs x
      where x.formule_id = f.id and x.parcours = 'scolaire' and x.concours_id is null and x.specialite_id is null
        and (x.subject_id is null or x.subject_id = ls.subject_id) and (x.level_id is null or x.level_id = p_level)
      order by (x.level_id is not null) desc, (x.subject_id is not null) desc limit 1
    ) t
  where ls.level_id = p_level and f.active and t.prix_xof is not null
    and exists (select 1 from public.special_config c where c.vente_ouverte)
  order by f.duree_jours, f.id, ls.subject_id;
$$;

-- 4. Un agent et une mission par abonnement. L'élève ne choisit jamais son agent.
create table public.ai_missions_offres (
  offre text primary key check (offre in ('gratuit', 'standard', 'premium', 'special')),
  agent_id text not null references public.ai_agents(id) default 'athena',
  mission text not null check (char_length(mission) between 10 and 1000),
  updated_at timestamptz not null default now()
);
insert into public.ai_missions_offres (offre, mission) values
  ('gratuit', 'Fais comprendre l’idée essentielle de la leçon demandée, avec un exemple court. Utilise seulement les cours gratuits fournis.'),
  ('standard', 'Enseigne la leçon comme en classe, puis entraîne l’élève avec des exercices du niveau de son examen.'),
  ('premium', 'Va plus loin que le cours : méthode complète, exercices difficiles de type examen, et correction détaillée de chaque erreur.'),
  ('special', 'L’élève est inscrit pour des matières précises. Fais-le progresser dans ces matières jusqu’au niveau de son examen, du plus simple au plus difficile.');
alter table public.ai_missions_offres enable row level security;
revoke all on table public.ai_missions_offres from public, anon, authenticated;
grant select, update on table public.ai_missions_offres to service_role;
-- Ces agents peuvent maintenant être activés à la main. Ils restent éteints, et les plafonds de dépense ne changent pas.
update public.ai_agents set ready = true, max_output_tokens = greatest(max_output_tokens, 2500)
  where id in ('newton', 'sofia', 'hermes', 'nova') and for_students;

revoke all on function public.messages_non_lus(uuid) from public, anon, authenticated;
revoke all on function public.messages_envoyer(text, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.special_tarifs_classe(integer) from public, anon, authenticated;
grant execute on function public.messages_non_lus(uuid) to service_role;
grant execute on function public.messages_envoyer(text, text, text, integer, integer) to service_role;
grant execute on function public.special_tarifs_classe(integer) to service_role;
notify pgrst, 'reload schema';

commit;
