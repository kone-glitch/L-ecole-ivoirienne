-- Nécessite 20270122. Les Terminales B, E, F1 à F4 et G1 à G3 reçoivent les matières propres à leur série.
-- Mêmes matières que la Première de la série ; la G3, sans Première sur le site, reprend la liste de la G2.
-- Ajout seul : aucune matière, aucun coefficient et aucun prix existant ne change.
begin;

do $$ begin
  if (select count(*) from public.subjects where slug in ('economie', 'droit', 'comptabilite', 'secretariat', 'informatique',
    'dessin-technique', 'construction-mecanique', 'electronique', 'electrotechnique', 'genie-civil')) <> 10
  then raise exception 'MATIERES_TECHNIQUES_ABSENTES'; end if;
end $$;

insert into public.level_subjects (level_id, subject_id, coefficient)
select l.id, s.id, 1 from (values
  ('TLE_B', 'economie'),
  ('TLE_E', 'construction-mecanique'), ('TLE_E', 'dessin-technique'),
  ('TLE_F1', 'construction-mecanique'), ('TLE_F1', 'dessin-technique'),
  ('TLE_F2', 'electronique'),
  ('TLE_F3', 'electrotechnique'), ('TLE_F3', 'dessin-technique'),
  ('TLE_F4', 'genie-civil'), ('TLE_F4', 'dessin-technique'),
  ('TLE_G1', 'secretariat'), ('TLE_G1', 'droit'), ('TLE_G1', 'economie'), ('TLE_G1', 'informatique'),
  ('TLE_G2', 'comptabilite'), ('TLE_G2', 'droit'), ('TLE_G2', 'economie'), ('TLE_G2', 'informatique'),
  ('TLE_G3', 'comptabilite'), ('TLE_G3', 'droit'), ('TLE_G3', 'economie'), ('TLE_G3', 'informatique')
) x(code, slug)
  join public.levels l on l.code = x.code
  join public.subjects s on s.slug = x.slug
on conflict (level_id, subject_id) do nothing;

commit;
