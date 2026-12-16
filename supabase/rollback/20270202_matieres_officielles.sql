-- Remet les 97 liens retirés (tous au coefficient 1) et l'ancien comptage des leçons.
begin;
insert into public.level_subjects (level_id, subject_id, coefficient)
select l.id, s.id, 1 from public.levels l cross join public.subjects s
where l.cycle = 'lycee' and (s.slug = 'edhc'
  or s.slug in ('allemand', 'espagnol') and l.code ~ '^((1ERE|TLE)_(C|D|E|F[1-7])|2NDE_(T[123]|F2))$'
  or s.slug = 'pc' and l.code ~ '^TLE_A[12]?$'
  or s.slug = 'svt' and l.code ~ '^TLE_(E|F[1-4]|G[123])$')
on conflict (level_id, subject_id) do nothing;
create or replace function public.lecons_etat() returns jsonb
language sql stable security definer set search_path = '' as $$
  with l as (select level_id, subject_id, lecon_no, bool_and(published) publiee, bool_or(publier_le is not null) programmee
    from public.resources where lecon_no is not null and subject_id is not null group by 1, 2, 3),
  t as (select level_id, subject_id, count(*) total, count(*) filter (where publiee) publiees,
      count(*) filter (where programmee and not publiee) programmees from l group by 1, 2)
  select coalesce(jsonb_agg(to_jsonb(t)), '[]') from t;
$$;
commit;
