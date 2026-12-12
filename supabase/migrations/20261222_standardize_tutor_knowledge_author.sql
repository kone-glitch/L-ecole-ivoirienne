-- Uniformise l'auteur des fiches Terminale/Troisième ajoutées par le corpus
-- initial. Les autres sources saisies dans l'administration restent intactes.

update public.ai_knowledge
set source = 'L’École Ivoirienne'
where source in (
  'DPFC Côte d’Ivoire — synthèse pédagogique École Ivoirienne',
  'DPFC Côte d’Ivoire — programmes éducatifs de 3e, synthèse pédagogique École Ivoirienne',
  'Exercice original École Ivoirienne',
  'Sujet blanc original École Ivoirienne — non officiel'
);
