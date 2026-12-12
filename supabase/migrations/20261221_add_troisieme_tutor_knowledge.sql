-- Complément idempotent pour les bases qui avaient déjà exécuté la migration
-- Terminale avant l'ajout de la classe de Troisième.

do $troisieme$
declare
  v_level_id integer;
begin
  if to_regprocedure('public.search_knowledge_for_tier(integer,text,integer,text)') is null then
    raise exception 'Exécutez d’abord 20261220_terminal_tutor_knowledge.sql.';
  end if;

  select id into v_level_id
  from public.levels
  where name = 'Troisième';

  if v_level_id is null then
    raise exception 'Le niveau « Troisième » est absent de public.levels.';
  end if;

  insert into public.ai_knowledge
    (level_id, subject_id, chapter, title, kind, keywords, body, source, access_tier, active)
  select
    v_level_id, null, 'Programme annuel — BEPC',
    'Programme et repères de révision — Troisième',
    'programme', 'programme troisième 3e BEPC matières chapitres révisions',
    'Repères du programme et du BEPC — Mathématiques : calcul littéral, racines carrées, calcul numérique, équations et inéquations dans R, systèmes dans R×R, applications affines, statistiques, triangle rectangle, théorème de Thalès, angles inscrits, vecteurs et coordonnées, équations de droites, solides et transformations du plan. Physique-Chimie : optique (lentilles, œil), mécanique (masse/poids, forces, équilibre, travail, puissance et énergie), électricité (puissance/énergie, loi d’Ohm et circuits), réactions chimiques (eau, alcanes, oxydation-réduction, acides/bases). SVT : nutrition humaine, digestion, sang et circulation; reproduction, prévention des grossesses précoces et VIH; relations sols-plantes, dégradation, protection et amélioration des sols. Ajoute Français, Anglais, Histoire-Géographie, EDHC et EPS selon l’emploi du temps. Ces repères synthétisent les programmes éducatifs de 3e publiés par la DPFC; les sujets blancs ci-dessous sont originaux.',
    'L’École Ivoirienne',
    'gratuit', true
  where not exists (
    select 1 from public.ai_knowledge k
    where k.level_id = v_level_id
      and k.title = 'Programme et repères de révision — Troisième'
      and k.source = 'L’École Ivoirienne'
  );

  insert into public.ai_knowledge
    (level_id, subject_id, chapter, title, kind, keywords, body, source, access_tier, active)
  select
    v_level_id, null, 'Entraînement corrigé',
    'Exercice corrigé — Troisième', 'exercice',
    'exercice corrigé entraînement troisième 3e BEPC',
    'Mathématiques — 1) Résous 3x−5=16. Réponse : x=7. 2) Un triangle rectangle a pour côtés de l’angle droit 6 cm et 8 cm. Calcule l’hypoténuse. Réponse : √(36+64)=10 cm. Physique — Un appareil de 60 W fonctionne 3 h : E=Pt=180 Wh=0,18 kWh. SVT — Cite deux rôles des aliments énergétiques et une pratique de protection du sol. Correction : glucides/lipides fournissent de l’énergie; le paillage ou la jachère limite la dégradation du sol.',
    'L’École Ivoirienne', 'standard', true
  where not exists (
    select 1 from public.ai_knowledge k
    where k.level_id = v_level_id
      and k.title = 'Exercice corrigé — Troisième'
      and k.source = 'L’École Ivoirienne'
  );

  insert into public.ai_knowledge
    (level_id, subject_id, chapter, title, kind, keywords, body, source, access_tier, active)
  select
    v_level_id, null, 'Sujet blanc et corrigé BEPC',
    'Sujet blanc BEPC corrigé — Troisième', 'exercice',
    'sujet blanc BEPC examen corrigé troisième 3e',
    'Sujet blanc original BEPC — 1) Mathématiques : développe (x−3)(x+4), résous 2x+7=19, puis dans un triangle rectangle de côtés 5 cm et 12 cm calcule l’hypoténuse. Corrigé : x²+x−12 ; x=6 ; hypoténuse=13 cm. 2) Physique-Chimie : une résistance de 6 Ω est traversée par 2 A. Calcule U et P. Corrigé : U=RI=12 V ; P=UI=24 W. 3) SVT : explique en deux étapes le trajet d’un aliment dans la digestion et donne deux moyens de protéger un sol cultivé. 4) Français : rédige un paragraphe argumenté sur l’importance de la scolarisation. Sujet original d’entraînement, non annale officielle; réviser aussi les chapitres et épreuves au programme de l’établissement.',
    'L’École Ivoirienne', 'premium', true
  where not exists (
    select 1 from public.ai_knowledge k
    where k.level_id = v_level_id
      and k.title = 'Sujet blanc BEPC corrigé — Troisième'
      and k.source = 'L’École Ivoirienne'
  );
end;
$troisieme$;
