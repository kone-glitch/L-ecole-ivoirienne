-- LEI Spécial reçoit les mêmes systèmes que l'offre générale, mais seulement dans les matières payées :
-- bibliothèque, quiz et examens, cours du jour, téléchargements, fiches du tuteur.
-- Chaque système se règle dans l'administration. Les droits restent séparés de l'abonnement général.
-- Aucun prix, aucun quota et aucune ouverture à la vente ne change. À appliquer avant la mise en ligne du code.
begin;

alter table public.special_config
  add column if not exists bibliotheque boolean not null default true,
  add column if not exists quiz_examens boolean not null default true,
  add column if not exists cours_du_jour boolean not null default true,
  add column if not exists telechargements boolean not null default true;

-- Niveau payé pour la matière. Standard : contenus Standard. Premium : tout. Gratuit : aucune ligne, donc aucun droit.
-- Une matière payée avant les niveaux ouvrait tout : elle devient Premium.
alter table public.special_abonnements add column niveau text not null default 'premium' check (niveau in ('standard', 'premium'));
alter table public.special_abonnements alter column niveau set default 'standard';

-- Une seule règle pour tous les systèmes : matière payée, en cours, au bon niveau, dans un système allumé.
create or replace function public.special_ouvre(p_student uuid, p_subject integer, p_systeme text, p_offre text default 'standard')
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.special_abonnements a join public.special_config c on c.singleton
    where a.client_id = p_student and a.subject_id = p_subject and a.parcours = 'scolaire'
      and a.annule_le is null and now() >= a.debut and now() < a.fin
      and (p_offre <> 'premium' or a.niveau = 'premium')
      and case p_systeme when 'bibliotheque' then c.bibliotheque when 'quiz_examens' then c.quiz_examens
        when 'cours_du_jour' then c.cours_du_jour when 'telechargements' then c.telechargements else false end);
$$;

-- Pour la règle de lecture de la bibliothèque : l'élève connecté ne peut interroger que ses propres droits.
create or replace function public.special_mes_documents(p_offre text)
returns setof integer
language sql
stable
security definer
set search_path = ''
as $$
  select distinct a.subject_id from public.special_abonnements a
  where a.client_id = auth.uid() and public.special_ouvre(auth.uid(), a.subject_id, 'bibliotheque', p_offre);
$$;

-- Quiz et examens : comme avant, avec le réglage.
create or replace function public.examen_autorise(p_student uuid, p_subject integer, p_offre public.access_tier default 'standard')
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(case public.current_tier(p_student)::text when 'premium' then true when 'standard' then p_offre::text <> 'premium' end, false)
    or public.special_ouvre(p_student, p_subject, 'quiz_examens', p_offre::text);
$$;

-- Emploi du temps et cours du jour : comme avant, avec le réglage.
create or replace function public.cours_matieres(p_student uuid)
returns table (subject_id integer, coefficient numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select ls.subject_id, ls.coefficient::numeric
  from public.profiles p join public.level_subjects ls on ls.level_id = p.level_id
  where p.id = p_student and p.role::text = 'student'
    and (public.current_tier(p_student)::text in ('standard', 'premium')
      or public.special_ouvre(p_student, ls.subject_id, 'cours_du_jour'));
$$;

-- Bibliothèque : sa classe, puis l'offre générale ou une matière payée. Même règle que les examens :
-- en Spécial Premium tous les documents de la matière, en Spécial Standard ceux qui ne sont pas Premium.
alter policy resources_read on public.resources
  using (auth.uid() is not null and published
    and level_id = (select p.level_id from public.profiles p where p.id = auth.uid())
    and ((current_tier(auth.uid()) > 'gratuit'::public.access_tier and access_tier <= current_tier(auth.uid()))
      or (access_tier < 'premium'::public.access_tier and subject_id in (select public.special_mes_documents('standard')))
      or subject_id in (select public.special_mes_documents('premium'))));

-- Fiches du tuteur : p_ouvertes ajoute les matières payées, p_premium celles payées en Premium, sans toucher au reste de la recherche.
drop function public.chercher_fiches(integer, integer, integer[], text, integer, text);
create function public.chercher_fiches(
  p_level integer, p_concours integer, p_matieres integer[], p_question text, p_limit integer, p_tier text,
  p_ouvertes integer[] default '{}', p_premium integer[] default '{}')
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
         définir définis calcule calculer trouver exemple besoin sujet programme chapitre résumé ce cette est sont sur avec pour dans le la les un une des du au aux')))
    limit 20
  ), fiches as (
    select k.id, k.title, k.kind, k.body, k.created_at, k.subject_id,
      public.texte_recherche(concat_ws(' ', k.title, k.chapter, k.keywords)) entete, public.texte_recherche(k.body) corps
    from public.ai_knowledge k
    where k.active and (p_level is null) <> (p_concours is null)
      and (k.level_id = p_level or k.concours_id = p_concours)
      and (p_matieres is null or k.subject_id = any(p_matieres)) and k.kind <> 'consignes'
      and (case k.access_tier::text when 'premium' then 2 when 'standard' then 1 else 0 end
        <= case p_tier when 'premium' then 2 when 'standard' then 1 else 0 end
        or (k.subject_id = any(p_ouvertes) and k.access_tier::text <> 'premium') or k.subject_id = any(p_premium))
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
  -- Le tuteur va d'abord dans la rubrique demandée (exercice, formule, méthode, erreurs) et dans la matière nommée.
  order by n.note
      * case when f.kind = case
          when lower(p_question) ~ 'exercice|entra[iî]n' then 'exercice'
          when lower(p_question) ~ 'formule' then 'formule'
          when lower(p_question) ~ 'm[ée]thode' then 'methode'
          when lower(p_question) ~ 'erreur|pi[èe]ge' then 'erreurs' end then 2 else 1 end
      * case when exists (select 1 from public.subjects s where s.id = f.subject_id
          and tsvector_to_array(public.texte_recherche(s.name)) && tsvector_to_array(public.texte_recherche(left(p_question, 1000)))) then 2 else 1 end
    desc, f.created_at desc, f.title
  limit least(greatest(coalesce(p_limit, 3), 1), 5);
$function$;

create or replace function public.lei_cours(p_user uuid, p_espace text, p_concours integer, p_subject integer, p_question text,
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
      p_question, p_limit, public.current_tier(p_user)::text,
      -- Jamais dans un concours : les droits scolaires n'y ouvrent rien.
      case when p_espace = 'scolaire' then array(select distinct s.subject_id from public.special_abonnements s
        where s.client_id = p_user and public.special_ouvre(p_user, s.subject_id, 'bibliotheque')) else '{}' end,
      case when p_espace = 'scolaire' then array(select distinct s.subject_id from public.special_abonnements s
        where s.client_id = p_user and public.special_ouvre(p_user, s.subject_id, 'bibliotheque', 'premium')) else '{}' end) f
  where a.agent is not null;
$$;

revoke all on function public.special_ouvre(uuid, integer, text, text), public.special_mes_documents(text),
  public.chercher_fiches(integer, integer, integer[], text, integer, text, integer[], integer[]) from public, anon, authenticated, service_role;
-- anon aussi : la page d'accueil lit resources sans compte. Sans élève connecté, la fonction ne rend rien.
grant execute on function public.special_mes_documents(text) to anon, authenticated, service_role;

commit;
