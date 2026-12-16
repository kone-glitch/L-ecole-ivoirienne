-- Matières par classe d'après la circulaire n° 0311/MENA/CAB/DPFC du 1er septembre 2025 (horaires du secondaire général).
-- Retire seulement des liens classe-matière : aucune leçon, aucun prix et aucun compte n'est supprimé.
begin;

delete from public.level_subjects x
using public.levels l, public.subjects s
where l.id = x.level_id and s.id = x.subject_id and l.cycle = 'lycee' and (
  -- EDHC : de la 6e à la 3e seulement.
  s.slug = 'edhc'
  -- LV2 : facultative en Première et Terminale C et D, et jamais composée dans les séries industrielles. Elle reste en Seconde C.
  or s.slug in ('allemand', 'espagnol') and l.code ~ '^((1ERE|TLE)_(C|D|E|F[1-7])|2NDE_(T[123]|F2))$'
  -- Physique-chimie : absente de la Terminale A.
  or s.slug = 'pc' and l.code ~ '^TLE_A[12]?$'
  -- SVT : même liste que la Première de la même série technique.
  or s.slug = 'svt' and l.code ~ '^TLE_(E|F[1-4]|G[123])$'
);

-- L'écran Leçons ne montre que les matières de la classe. Une leçon déjà publiée ou programmée reste visible, pour pouvoir la retirer.
create or replace function public.lecons_etat() returns jsonb
language sql stable security definer set search_path = '' as $$
  with l as (select level_id, subject_id, lecon_no, bool_and(published) publiee, bool_or(publier_le is not null) programmee,
      bool_or(published or publier_le is not null) engagee
    from public.resources where lecon_no is not null and subject_id is not null group by 1, 2, 3),
  t as (select level_id, subject_id, count(*) total, count(*) filter (where publiee) publiees,
      count(*) filter (where programmee and not publiee) programmees from l group by 1, 2
    having bool_or(engagee)
      or exists (select 1 from public.level_subjects x where x.level_id = l.level_id and x.subject_id = l.subject_id)
      or not exists (select 1 from public.level_subjects x where x.level_id = l.level_id))
  select coalesce(jsonb_agg(to_jsonb(t)), '[]') from t;
$$;

commit;
