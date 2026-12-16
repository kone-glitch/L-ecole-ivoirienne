-- Leçons numérotées, verrouillées dans l'administration, publiées à la main ou à une heure programmée.
-- À appliquer AVANT le code du site. Aucune donnée n'est supprimée.
-- Les textes des leçons ne figurent pas ici : ce dépôt est public.
begin;

alter table public.resources
  add column publier_le timestamptz,
  add column cle_lecon text check (cle_lecon ~ '^[a-z0-9][a-z0-9-]{2,79}$'),
  add constraint resources_programme_verrouille check (publier_le is null or not published),
  add constraint resources_lecon_classe unique (level_id, cle_lecon);
create index resources_a_publier_idx on public.resources (publier_le) where publier_le is not null;

-- Le tuteur suit le cadenas : une leçon verrouillée ne lui sert pas.
create function public.lecon_suivre_tuteur() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    update public.ai_knowledge k set active = false where k.clair_id = old.cle_lecon and k.level_id = old.level_id;
    return old;
  end if;
  update public.ai_knowledge k set active = new.published and new.body is not null, title = new.title, body = coalesce(new.body, k.body),
    access_tier = new.access_tier, subject_id = new.subject_id
  where k.clair_id = new.cle_lecon and k.level_id = new.level_id;
  if not found and new.published and new.body is not null then
    insert into public.ai_knowledge (level_id, subject_id, title, kind, keywords, body, source, access_tier, active,
      clair_origine, clair_id, clair_empreinte, valide_le)
    select new.level_id, new.subject_id, new.title, case when new.type::text = 'exercice' then 'exercice' else 'cours' end,
      (select s.name from public.subjects s where s.id = new.subject_id), new.body, new.source, new.access_tier, true,
      'fichier', new.cle_lecon, md5(new.body), now();
  end if;
  return new;
end $$;
create trigger lecon_tuteur after insert or update of published, title, body, access_tier, subject_id on public.resources
  for each row when (new.cle_lecon is not null) execute function public.lecon_suivre_tuteur();
create trigger lecon_tuteur_retrait after delete on public.resources
  for each row when (old.cle_lecon is not null) execute function public.lecon_suivre_tuteur();

-- Aucun autre écran ne peut rendre au tuteur une leçon encore verrouillée.
create function public.lecon_garder_cadenas() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.resources r where r.level_id = new.level_id and r.cle_lecon = new.clair_id and not r.published) then
    new.active := false;
  end if;
  return new;
end $$;
create trigger lecon_cadenas before insert or update of active on public.ai_knowledge
  for each row when (new.active and new.clair_id is not null) execute function public.lecon_garder_cadenas();

-- Une leçon = un numéro dans une classe et une matière : cours, exercices et sujets s'ouvrent ensemble.
create function public.lecons_publication(p_level integer, p_subject integer, p_action text, p_plan jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if p_action is null or p_action not in ('publier', 'verrouiller', 'programmer') then raise exception 'ACTION'; end if;
  if p_action = 'programmer' and exists (select 1 from jsonb_to_recordset(p_plan) x(no integer, le timestamptz)
      where x.le is null or x.le <= now() or x.le > now() + interval '2 years') then raise exception 'DATE'; end if;
  update public.resources r set published = (p_action = 'publier'), publier_le = case when p_action = 'programmer' then x.le end
  from jsonb_to_recordset(p_plan) x(no integer, le timestamptz)
  where r.level_id = p_level and r.subject_id = p_subject and r.lecon_no = x.no and (p_action <> 'programmer' or not r.published);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create function public.lecons_publier_dues() returns integer
language sql security definer set search_path = '' as $$
  with m as (update public.resources set published = true, publier_le = null
    where publier_le <= now() and not published returning 1)
  select count(*)::integer from m;
$$;

-- Par classe et matière : nombre de leçons, publiées, programmées.
create function public.lecons_etat() returns jsonb
language sql stable security definer set search_path = '' as $$
  with l as (select level_id, subject_id, lecon_no, bool_and(published) publiee, bool_or(publier_le is not null) programmee
    from public.resources where lecon_no is not null and subject_id is not null group by 1, 2, 3),
  t as (select level_id, subject_id, count(*) total, count(*) filter (where publiee) publiees,
      count(*) filter (where programmee and not publiee) programmees from l group by 1, 2)
  select coalesce(jsonb_agg(to_jsonb(t)), '[]') from t;
$$;

revoke all on function public.lecon_suivre_tuteur(), public.lecon_garder_cadenas(), public.lecons_publication(integer, integer, text, jsonb),
  public.lecons_publier_dues(), public.lecons_etat() from public, anon, authenticated;
grant execute on function public.lecons_publication(integer, integer, text, jsonb), public.lecons_etat() to service_role;

-- Les leçons déjà copiées de Clair deviennent des leçons numérotées et verrouillées (le déclencheur les retire aussi du tuteur).
-- Identifiant : cours-<bloc>-<matière>-<offre>-<rang>-<partie>. Exercices et sujets prennent le numéro du cours qui les précède.
insert into public.resources (title, type, level_id, subject_id, source, access_tier, published, body, lecon_no, cle_lecon)
select left(case
      when strpos(k.title, ' · ') > 0 or p.une = upper(p.une) then k.title
      when char_length(p.une) <= 90 then k.title || ' · ' || p.une
      else k.title || ' · L’essentiel en mots simples' end, 200),
  (case when k.kind = 'exercice' then 'exercice' else 'cours' end)::public.resource_type,
  k.level_id, k.subject_id, k.source, k.access_tier, false, k.body,
  greatest(1, count(*) filter (where k.access_tier = 'gratuit') over (partition by k.level_id, k.subject_id
    order by split_part(k.clair_id, '-', 2)::integer, split_part(k.clair_id, '-', 3),
      split_part(k.clair_id, '-', 5)::integer, split_part(k.clair_id, '-', 6)::integer rows unbounded preceding)),
  k.clair_id
from public.ai_knowledge k cross join lateral (select split_part(k.body, E'\n', 1) une) p
where k.clair_origine = 'clair' and k.active and k.level_id is not null and k.clair_id ~ '^cours-\d+-[a-z]+-[a-z]+-\d+-\d+$';

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('lecons-programmees', '* * * * *', 'select public.lecons_publier_dues()');
  end if;
end $$;
commit;
