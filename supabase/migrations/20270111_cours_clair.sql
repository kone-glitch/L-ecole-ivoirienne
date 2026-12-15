-- Cours écrits sur Clair (ou envoyés par fichier), validés leçon par leçon avant d'entrer
-- dans la base de connaissances, puis répartis par zone : une classe ou un concours, jamais les deux.
-- Nécessite 20270108 et 20270109. À appliquer AVANT le code du site.
-- Additif : les fiches existantes ne changent pas, aucune donnée n'est supprimée.
begin;

alter table public.ai_knowledge
  alter column level_id drop not null,
  add column concours_id integer references public.concours(id),
  add constraint ai_knowledge_une_zone check ((level_id is null) <> (concours_id is null)),
  add column clair_origine text check (clair_origine in ('clair', 'fichier')),
  add column clair_id text,
  add column clair_empreinte text,
  add column valide_par uuid references public.profiles(id) on delete set null,
  add column valide_le timestamptz,
  add constraint ai_knowledge_clair_complet
    check ((clair_id is null) = (clair_origine is null) and (clair_id is null) = (clair_empreinte is null));
create unique index ai_knowledge_clair_idx on public.ai_knowledge (clair_origine, clair_id, level_id, concours_id)
  nulls not distinct where clair_id is not null;
create index ai_knowledge_concours_idx on public.ai_knowledge (concours_id) where concours_id is not null;

-- Leçons lues, en attente de validation. Une proposition n'a aucun effet sur le tuteur.
create table public.clair_propositions (
  origine text not null check (origine in ('clair', 'fichier')),
  id text not null check (id ~ '^[a-z0-9][a-z0-9-]{2,79}$'),
  level_ids integer[] not null default '{}' check (cardinality(level_ids) <= 30),
  concours_ids integer[] not null default '{}' check (cardinality(concours_ids) <= 30),
  subject_id integer not null references public.subjects(id) on delete cascade,
  chapitre text check (char_length(chapitre) <= 200),
  titre text not null check (char_length(titre) between 3 and 200),
  genre text not null check (genre in ('cours', 'methode', 'formule', 'exercice', 'erreurs')),
  offre public.access_tier not null,
  mots_cles text[] not null default '{}',
  -- 5 000 caractères : c'est ce que la recherche transmet au tuteur. Au-delà, la fin serait ignorée.
  contenu text not null check (char_length(contenu) between 30 and 5000),
  source text not null check (char_length(source) between 3 and 300),
  empreinte text not null,
  lu_le timestamptz not null default now(),
  primary key (origine, id),
  constraint clair_une_zone check ((cardinality(level_ids) = 0) <> (cardinality(concours_ids) = 0)),
  -- Le site Clair est public : un contenu payant ne doit jamais y être publié.
  constraint clair_payant_par_fichier check (origine = 'fichier' or offre = 'gratuit')
);
alter table public.clair_propositions enable row level security;
revoke all on table public.clair_propositions from public, anon, authenticated, service_role;

create function public.clair_importer(p_origine text, p_lecons jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_n integer;
begin
  if jsonb_typeof(p_lecons) is distinct from 'array' or jsonb_array_length(p_lecons) = 0 then
    raise exception 'Liste de leçons vide.';
  end if;
  lock table public.clair_propositions in exclusive mode;
  delete from public.clair_propositions where origine = p_origine;
  insert into public.clair_propositions
    (origine, id, level_ids, concours_ids, subject_id, chapitre, titre, genre, offre, mots_cles, contenu, source, empreinte)
  select p_origine, x.id, n.ids, c.ids, x.subject_id, x.chapitre, x.titre, x.genre, x.offre::public.access_tier,
    coalesce(x.mots_cles, '{}'), x.contenu, x.source,
    md5(jsonb_build_array(n.ids, c.ids, x.subject_id, x.chapitre, x.titre, x.genre, x.offre, x.mots_cles, x.contenu, x.source)::text)
  from jsonb_to_recordset(p_lecons) as x(id text, level_ids integer[], concours_ids integer[], subject_id integer, chapitre text, titre text,
      genre text, offre text, mots_cles text[], contenu text, source text)
    cross join lateral (select coalesce(array_agg(l.id order by l.id), '{}') ids
      from public.levels l where l.id = any(x.level_ids)) n
    cross join lateral (select coalesce(array_agg(o.id order by o.id), '{}') ids
      from public.concours o where o.id = any(x.concours_ids)) c;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

create function public.clair_etat()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with lignes as (
    select p.origine, p.id, p.level_ids, p.concours_ids, p.subject_id, p.chapitre, p.titre, p.genre, p.offre::text offre, p.contenu, p.source,
      p.empreinte,
      case
        when not exists (select 1 from public.ai_knowledge k where k.clair_origine = p.origine and k.clair_id = p.id) then 'nouvelle'
        when not exists (select 1 from public.ai_knowledge k
          where k.clair_origine = p.origine and k.clair_id = p.id and k.active) then 'desactivee'
        when (select count(*) from public.ai_knowledge k where k.clair_origine = p.origine and k.clair_id = p.id
            and k.active and (k.level_id = any(p.level_ids) or k.concours_id = any(p.concours_ids))
            and k.clair_empreinte = p.empreinte) = cardinality(p.level_ids) + cardinality(p.concours_ids)
          then 'identique'
        else 'modifiee' end statut
    from public.clair_propositions p
    union all
    -- Validée puis absente de Clair. Un fichier envoyé peut être partiel : il ne retire jamais rien.
    select k.clair_origine, k.clair_id, 
      coalesce(array_agg(k.level_id order by k.level_id) filter (where k.level_id is not null), '{}'),
      coalesce(array_agg(k.concours_id order by k.concours_id) filter (where k.concours_id is not null), '{}'), min(k.subject_id), min(k.chapter), min(k.title),
      min(k.kind), min(k.access_tier::text), min(k.body), min(k.source), min(k.clair_empreinte), 'retiree'
    from public.ai_knowledge k
    where k.clair_origine = 'clair' and k.active
      and exists (select 1 from public.clair_propositions p where p.origine = 'clair')
      and not exists (select 1 from public.clair_propositions p where p.origine = 'clair' and p.id = k.clair_id)
    group by k.clair_origine, k.clair_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('origine', l.origine, 'id', l.id, 'matiere', s.name, 'chapitre', l.chapitre,
      'espace', case when cardinality(l.concours_ids) > 0 then 'concours' else 'scolaire' end,
      'classes', coalesce((select string_agg(n.name, ', ' order by n.position, n.id) from public.levels n where n.id = any(l.level_ids)),
        (select string_agg(o.nom, ', ' order by o.position, o.id) from public.concours o where o.id = any(l.concours_ids))),
      'titre', l.titre, 'genre', l.genre, 'offre', l.offre, 'contenu', l.contenu, 'source', l.source,
      'empreinte', l.empreinte, 'statut', l.statut) order by s.name, l.concours_ids, l.level_ids, l.chapitre, l.titre), '[]')
  from lignes l join public.subjects s on s.id = l.subject_id;
$$;

-- Valide exactement les textes affichés : toute leçon changée entre-temps annule l'ensemble.
create function public.clair_valider(p_lecons jsonb, p_admin uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lecon jsonb;
  p public.clair_propositions;
  v_n integer := 0;
begin
  if jsonb_typeof(p_lecons) is distinct from 'array' or jsonb_array_length(p_lecons) = 0 then return 0; end if;
  lock table public.clair_propositions in exclusive mode;
  for v_lecon in select * from jsonb_array_elements(p_lecons) loop
    select * into p from public.clair_propositions c
    where c.origine = v_lecon->>'origine' and c.id = v_lecon->>'id' and c.empreinte = v_lecon->>'empreinte';
    if not found then raise exception 'LECON_CHANGEE'; end if;
    -- Pas de cours de concours hors du programme vérifié sur une source officielle.
    if exists (select 1 from unnest(p.concours_ids) o where not exists (select 1 from public.concours_matieres m
        where m.concours_id = o and m.subject_id = p.subject_id)) then
      raise exception 'MATIERE_HORS_CONCOURS';
    end if;
    update public.ai_knowledge k set active = false
    where k.clair_origine = p.origine and k.clair_id = p.id
      and not coalesce(k.level_id = any(p.level_ids), k.concours_id = any(p.concours_ids));
    -- Le nom de la matière fait partie des mots-clés : « cours de français » doit trouver la leçon.
    insert into public.ai_knowledge (level_id, concours_id, subject_id, chapter, title, kind, keywords, body, source, access_tier, active,
      clair_origine, clair_id, clair_empreinte, valide_par, valide_le)
    select z.niveau, z.concours, p.subject_id, p.chapitre, p.titre, p.genre, concat_ws(' ', s.name, array_to_string(p.mots_cles, ' ')),
      p.contenu, p.source, p.offre, true, p.origine, p.id, p.empreinte, p_admin, now()
    from (select n niveau, null::integer concours from unnest(p.level_ids) n
        union all select null, o from unnest(p.concours_ids) o) z
      cross join public.subjects s where s.id = p.subject_id
    on conflict (clair_origine, clair_id, level_id, concours_id) where clair_id is not null do update set subject_id = excluded.subject_id, chapter = excluded.chapter,
      title = excluded.title, kind = excluded.kind, keywords = excluded.keywords, body = excluded.body, source = excluded.source,
      access_tier = excluded.access_tier, active = true, clair_empreinte = excluded.clair_empreinte,
      valide_par = excluded.valide_par, valide_le = excluded.valide_le;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- Le tuteur n'utilise plus la leçon. Elle est conservée et peut être validée de nouveau.
create function public.clair_desactiver(p_origine text, p_id text)
returns integer
language sql
security definer
set search_path = ''
as $$
  with m as (update public.ai_knowledge set active = false
    where clair_origine = p_origine and clair_id = p_id and active returning 1)
  select count(*)::integer from m;
$$;

-- Recherche du tuteur : même signature et mêmes droits, meilleur classement.
-- Avant, « explique », « cours » ou « moi » pesaient autant que « Pythagore ». Maintenant, les mots
-- généraux sont ignorés, un mot rare ou présent dans le titre compte plus, et les accents sont facultatifs.
create function public.texte_recherche(p_texte text)
returns tsvector
language sql
stable
set search_path = ''
as $$
  select to_tsvector('pg_catalog.french', translate(replace(lower(coalesce(p_texte, '')), 'œ', 'oe'),
    'àâäéèêëîïôöùûüç’', 'aaaeeeeiioouuuc '));
$$;
revoke all on function public.texte_recherche(text) from public, anon, authenticated;

-- Noyau commun : cherche dans UNE zone (une classe ou un concours), et au besoin dans certaines matières.
create function public.chercher_fiches(
  p_level integer, p_concours integer, p_matieres integer[], p_question text, p_limit integer, p_tier text)
returns table(id uuid, title text, kind text, extrait text)
language sql
stable
security definer
set search_path = ''
as $function$
  with mots as (
    select lexeme from unnest(public.texte_recherche(left(p_question, 1000)))
    where char_length(lexeme) >= 2
      and lexeme <> all (tsvector_to_array(public.texte_recherche(
        'cours leçon leçons exercice exercices explique expliquer explication expliquez aide aider aidez comment pourquoi
         quoi quel quelle quels quelles donne donner donnez moi toi peux peut veux veut voudrais faire fais fait faut
         comprendre comprends compris apprendre bonjour bonsoir salut merci stp svp plait question réponse définition
         définir définis calcule calculer trouver exemple besoin sujet programme chapitre résumé ce cette est sont sur avec pour dans')))
    limit 20
  ), fiches as (
    select k.id, k.title, k.kind, k.body, k.created_at,
      public.texte_recherche(concat_ws(' ', k.title, k.chapter, k.keywords)) entete, public.texte_recherche(k.body) corps
    from public.ai_knowledge k
    where k.active and (p_level is null) <> (p_concours is null)
      and (k.level_id = p_level or k.concours_id = p_concours)
      and (p_matieres is null or k.subject_id = any(p_matieres)) and k.kind <> 'consignes'
      and case k.access_tier::text when 'premium' then 2 when 'standard' then 1 else 0 end
        <= case p_tier when 'premium' then 2 when 'standard' then 1 else 0 end
  ), trouves as (
    select f.id, m.lexeme, case when m.lexeme = any(tsvector_to_array(f.entete)) then 2 else 1 end poids,
      count(*) over (partition by m.lexeme) frequence
    from fiches f join mots m
      on m.lexeme = any(tsvector_to_array(f.entete)) or m.lexeme = any(tsvector_to_array(f.corps))
  ), notes as (
    select t.id, sum(t.poids * ln(1 + (select count(*) from fiches)::numeric / t.frequence)) note
    from trouves t group by t.id
  )
  select f.id, f.title, f.kind, left(f.body, 5000)
  from fiches f join notes n on n.id = f.id
  order by n.note desc, f.created_at desc, f.title
  limit least(greatest(coalesce(p_limit, 3), 1), 5);
$function$;

revoke all on function public.chercher_fiches(integer, integer, integer[], text, integer, text) from public, anon, authenticated, service_role;

create or replace function public.search_knowledge_for_tier(
  p_level_id integer, p_question text, p_limit integer default 3, p_tier text default 'gratuit'::text)
returns table(id uuid, title text, kind text, extrait text)
language sql
stable
security definer
set search_path = ''
as $function$
  select * from public.chercher_fiches(p_level_id, null, null, p_question, p_limit, p_tier);
$function$;

-- Aiguillage : l'endroit désigne l'agent. Personne ne le choisit, ni l'élève, ni le navigateur, ni un autre agent.
-- Réponse vide : l'élève n'a pas accès à cet endroit, donc aucun agent et aucun cours.
create function public.lei_aiguiller(p_user uuid, p_espace text, p_concours integer, p_subject integer)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case p_espace
    when 'scolaire' then (
      -- ATHENA reste responsable. Le spécialiste prend le relais si l'offre ou un abonnement spécial l'ouvre.
      select coalesce((select g.id from public.special_agents a join public.ai_agents g on g.id = a.agent_id
          where p_concours is null and a.subject_id = p_subject and (g.min_tier <= public.current_tier(p_user)
            or exists (select 1 from public.special_abonnements b where b.client_id = p_user and b.parcours = 'scolaire'
              and b.level_id = p.level_id and b.subject_id = p_subject and b.annule_le is null
              and now() >= b.debut and now() < b.fin))), 'athena')
      from public.profiles p where p.id = p_user and p.role::text = 'student' and p.level_id is not null and p_concours is null)
    when 'concours' then case when p_concours is null
      then (select 'victor' where exists (select 1 from public.profiles where id = p_user))
      else (select c.agent_id from public.parcours_concours pc join public.concours c on c.id = pc.concours_id and c.publie
        where pc.candidat_id = p_user and pc.concours_id = p_concours and pc.actif) end
  end;
$$;

-- Les cours de l'endroit, et seulement eux. Un spécialiste ne reçoit que les cours de sa matière.
create function public.lei_cours(p_user uuid, p_espace text, p_concours integer, p_subject integer, p_question text,
  p_limit integer default 3)
returns table(id uuid, title text, kind text, extrait text)
language sql
stable
security definer
set search_path = ''
as $$
  select f.* from (select public.lei_aiguiller(p_user, p_espace, p_concours, p_subject) agent) a
    cross join lateral public.chercher_fiches(
      case when p_espace = 'scolaire' then (select level_id from public.profiles where profiles.id = p_user) end,
      case when p_espace = 'concours' then p_concours end,
      case when p_subject is not null then array[p_subject] end,
      p_question, p_limit, public.current_tier(p_user)::text) f
  where a.agent is not null;
$$;

-- Carte des zones pour l'administration : elle lit les vraies attributions, elle n'en crée pas.
create function public.lei_zones()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'matieres', (select coalesce(jsonb_agg(jsonb_build_object('nom', s.name, 'agent', coalesce(a.agent_id, 'athena'),
        'lecons', (select count(*) from public.ai_knowledge k where k.active and k.level_id is not null and k.subject_id = s.id),
        'classes', (select count(distinct k.level_id) from public.ai_knowledge k where k.active and k.subject_id = s.id))
        order by s.name), '[]')
      from public.subjects s left join public.special_agents a on a.subject_id = s.id),
    'sans_matiere', (select count(*) from public.ai_knowledge k
      where k.active and k.level_id is not null and k.subject_id is null and k.kind <> 'consignes'),
    'concours', (select coalesce(jsonb_agg(jsonb_build_object('nom', c.nom, 'agent', c.agent_id, 'publie', c.publie,
        'verifie', c.source_url is not null and c.verifie_le is not null,
        'matieres', (select count(distinct m.subject_id) from public.concours_matieres m where m.concours_id = c.id),
        'lecons', (select count(*) from public.ai_knowledge k where k.active and k.concours_id = c.id))
        order by c.position, c.id), '[]') from public.concours c));
$$;
revoke all on function public.lei_aiguiller(uuid, text, integer, integer), public.lei_cours(uuid, text, integer, integer, text, integer),
  public.lei_zones() from public, anon, authenticated;
grant execute on function public.lei_aiguiller(uuid, text, integer, integer), public.lei_cours(uuid, text, integer, integer, text, integer),
  public.lei_zones() to service_role;

revoke all on function public.clair_importer(text, jsonb), public.clair_etat(), public.clair_valider(jsonb, uuid),
  public.clair_desactiver(text, text) from public, anon, authenticated;
grant execute on function public.clair_importer(text, jsonb), public.clair_etat(), public.clair_valider(jsonb, uuid),
  public.clair_desactiver(text, text) to service_role;

commit;
