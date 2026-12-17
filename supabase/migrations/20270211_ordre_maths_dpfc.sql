-- Rang annuel vérifié des leçons de maths déjà présentes. Les rangs absents restent vides.
-- On ne modifie jamais resources.lecon_no, quiz, séances ou dates. Un titre divergent est ignoré.
begin;
with correspondances(code, no, position, titre) as (values
  ('3EME',1,1,'Calcul littéral%'),
  ('3EME',9,2,'%Thalès%'),
  ('3EME',2,3,'Racines carrées%'),
  ('3EME',8,4,'Triangle rectangle%'),
  ('3EME',10,6,'Angles inscrits%'),
  ('3EME',11,7,'Vecteurs%'),
  ('3EME',4,8,'Équations et inéquations%'),
  ('3EME',14,9,'Pyramides et cônes%'),
  ('3EME',7,10,'Statistique%'),
  ('3EME',12,11,'Coordonnées%'),
  ('3EME',13,12,'Équations de droites%'),
  ('3EME',6,13,'Applications affines%'),
  ('TLE_A1',4,3,'%Primitives%calcul intégral%'),
  ('TLE_A1',2,4,'%logarithme népérien%'),
  ('TLE_A1',3,5,'%exponentielle népérienne%'),
  ('TLE_A1',1,7,'Suites %'),
  ('TLE_A2',2,3,'%logarithme népérien%'),
  ('TLE_A2',3,4,'%exponentielle népérienne%'),
  ('TLE_A2',1,6,'Suites %'),
  ('TLE_C',3,2,'Limites et continuité%'),
  ('TLE_C',4,4,'Dérivabilité%'),
  ('TLE_C',5,6,'Primitives%'),
  ('TLE_C',6,7,'Fonction%logarithme%'),
  ('TLE_C',7,9,'Fonction%exponentielle%'),
  ('TLE_C',1,10,'Nombres complexes'),
  ('TLE_C',9,12,'Suites numériques%'),
  ('TLE_C',8,14,'Calcul intégral%'),
  ('TLE_C',12,16,'Probabilité conditionnelle%'),
  ('TLE_C',13,17,'Nombres complexes et géométrie%'),
  ('TLE_C',11,18,'Statistique%à deux variables%'),
  ('TLE_C',10,19,'Équations différentielles%'),
  ('TLE_D',3,1,'Limites et continuité%'),
  ('TLE_D',12,2,'Probabilité conditionnelle%'),
  ('TLE_D',4,3,'Dérivabilité%'),
  ('TLE_D',5,4,'Primitives%'),
  ('TLE_D',6,5,'Fonction%logarithme%'),
  ('TLE_D',7,6,'Fonction%exponentielle%'),
  ('TLE_D',9,7,'Suites numériques%'),
  ('TLE_D',1,8,'Nombres complexes'),
  ('TLE_D',8,9,'Calcul intégral%'),
  ('TLE_D',13,10,'Nombres complexes et géométrie%'),
  ('TLE_D',11,11,'Statistique%à deux variables%'),
  ('TLE_D',10,12,'Équations différentielles%')
)
insert into public.ordre_lecons (level_id,subject_id,lecon_no,position)
select l.id,s.id,c.no,c.position
from correspondances c
join public.levels l on l.code=c.code
join public.subjects s on s.slug='maths'
where not exists (select 1 from public.ordre_lecons o where o.level_id=l.id and o.subject_id=s.id)
  and exists (
    select 1 from public.resources r where r.level_id=l.id and r.subject_id=s.id
      and r.lecon_no=c.no and r.type::text='cours'
      and regexp_replace(r.title,'^Le[çc]on[[:space:]]+[0-9]+[[:space:]]*[:–—-]?[[:space:]]*','','i') ilike c.titre
  )
on conflict do nothing;
commit;
