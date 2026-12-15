-- Cours écrits sur Clair (ou envoyés par fichier), validés leçon par leçon avant d'entrer
-- dans la base de connaissances du tuteur. À appliquer AVANT le code du site.
-- Additif : les fiches existantes ne changent pas, aucune donnée n'est supprimée.
begin;

alter table public.ai_knowledge
  add column clair_origine text check (clair_origine in ('clair', 'fichier')),
  add column clair_id text,
  add column clair_empreinte text,
  add column valide_par uuid references public.profiles(id) on delete set null,
  add column valide_le timestamptz,
  add constraint ai_knowledge_clair_complet
    check ((clair_id is null) = (clair_origine is null) and (clair_id is null) = (clair_empreinte is null));
create unique index ai_knowledge_clair_idx on public.ai_knowledge (clair_origine, clair_id, level_id);

-- Leçons lues, en attente de validation. Une proposition n'a aucun effet sur le tuteur.
create table public.clair_propositions (
  origine text not null check (origine in ('clair', 'fichier')),
  id text not null check (id ~ '^[a-z0-9][a-z0-9-]{2,79}$'),
  level_ids integer[] not null check (cardinality(level_ids) between 1 and 30),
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
    (origine, id, level_ids, subject_id, chapitre, titre, genre, offre, mots_cles, contenu, source, empreinte)
  select p_origine, x.id, n.ids, x.subject_id, x.chapitre, x.titre, x.genre, x.offre::public.access_tier,
    coalesce(x.mots_cles, '{}'), x.contenu, x.source,
    md5(jsonb_build_array(n.ids, x.subject_id, x.chapitre, x.titre, x.genre, x.offre, x.mots_cles, x.contenu, x.source)::text)
  from jsonb_to_recordset(p_lecons) as x(id text, level_ids integer[], subject_id integer, chapitre text, titre text,
      genre text, offre text, mots_cles text[], contenu text, source text)
    cross join lateral (select array_agg(distinct l.id order by l.id) ids
      from public.levels l where l.id = any(x.level_ids)) n;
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
    select p.origine, p.id, p.level_ids, p.subject_id, p.chapitre, p.titre, p.genre, p.offre::text offre, p.contenu, p.source,
      p.empreinte,
      case
        when not exists (select 1 from public.ai_knowledge k where k.clair_origine = p.origine and k.clair_id = p.id) then 'nouvelle'
        when not exists (select 1 from public.ai_knowledge k
          where k.clair_origine = p.origine and k.clair_id = p.id and k.active) then 'desactivee'
        when (select count(*) from public.ai_knowledge k where k.clair_origine = p.origine and k.clair_id = p.id
            and k.active and k.level_id = any(p.level_ids) and k.clair_empreinte = p.empreinte) = cardinality(p.level_ids)
          then 'identique'
        else 'modifiee' end statut
    from public.clair_propositions p
    union all
    -- Validée puis absente de Clair. Un fichier envoyé peut être partiel : il ne retire jamais rien.
    select k.clair_origine, k.clair_id, array_agg(k.level_id order by k.level_id), min(k.subject_id), min(k.chapter), min(k.title),
      min(k.kind), min(k.access_tier::text), min(k.body), min(k.source), min(k.clair_empreinte), 'retiree'
    from public.ai_knowledge k
    where k.clair_origine = 'clair' and k.active
      and exists (select 1 from public.clair_propositions p where p.origine = 'clair')
      and not exists (select 1 from public.clair_propositions p where p.origine = 'clair' and p.id = k.clair_id)
    group by k.clair_origine, k.clair_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('origine', l.origine, 'id', l.id, 'matiere', s.name, 'chapitre', l.chapitre,
      'classes', (select string_agg(n.name, ', ' order by n.position, n.id) from public.levels n where n.id = any(l.level_ids)),
      'titre', l.titre, 'genre', l.genre, 'offre', l.offre, 'contenu', l.contenu, 'source', l.source,
      'empreinte', l.empreinte, 'statut', l.statut) order by s.name, l.level_ids, l.chapitre, l.titre), '[]')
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
    update public.ai_knowledge k set active = false
    where k.clair_origine = p.origine and k.clair_id = p.id and not (k.level_id = any(p.level_ids));
    -- Le nom de la matière fait partie des mots-clés : « cours de français » doit trouver la leçon.
    insert into public.ai_knowledge (level_id, subject_id, chapter, title, kind, keywords, body, source, access_tier, active,
      clair_origine, clair_id, clair_empreinte, valide_par, valide_le)
    select n, p.subject_id, p.chapitre, p.titre, p.genre, concat_ws(' ', s.name, array_to_string(p.mots_cles, ' ')),
      p.contenu, p.source, p.offre, true, p.origine, p.id, p.empreinte, p_admin, now()
    from unnest(p.level_ids) n cross join public.subjects s where s.id = p.subject_id
    on conflict (clair_origine, clair_id, level_id) do update set subject_id = excluded.subject_id, chapter = excluded.chapter,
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

create or replace function public.search_knowledge_for_tier(
  p_level_id integer, p_question text, p_limit integer default 3, p_tier text default 'gratuit'::text)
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
    where k.active and k.level_id = p_level_id and k.kind <> 'consignes'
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

revoke all on function public.clair_importer(text, jsonb), public.clair_etat(), public.clair_valider(jsonb, uuid),
  public.clair_desactiver(text, text) from public, anon, authenticated;
grant execute on function public.clair_importer(text, jsonb), public.clair_etat(), public.clair_valider(jsonb, uuid),
  public.clair_desactiver(text, text) to service_role;

commit;
