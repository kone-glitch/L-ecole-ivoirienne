-- Offre Gratuit : plus d'accès à la bibliothèque (cours, fiches, annales, examens blancs) ni aux quiz.
-- La règle est dans la base : l'accès direct est refusé aussi, pas seulement les écrans.
-- Standard et Premium ne changent pas. Les administrateurs gardent leurs propres règles.
begin;

alter policy resources_read on public.resources
  using (auth.uid() is not null and published
    and current_tier(auth.uid()) > 'gratuit'::public.access_tier
    and access_tier <= current_tier(auth.uid()));

alter policy quiz_questions_read on public.quiz_questions
  using (auth.uid() is not null and published
    and current_tier(auth.uid()) > 'gratuit'::public.access_tier);

commit;
