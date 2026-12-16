-- Un élève ne lit que les documents publiés pour sa classe : cours, fiches, annales, corrigés, examens blancs.
-- La règle est dans la base : une adresse recopiée ou un appel direct est refusé aussi.
-- Les quiz et les examens vérifient déjà la classe (quiz_corriger, examen_commencer).
-- Les administrateurs gardent leur propre règle.
begin;

alter policy resources_read on public.resources
  using (auth.uid() is not null and published
    and level_id = (select p.level_id from public.profiles p where p.id = auth.uid())
    and current_tier(auth.uid()) > 'gratuit'::public.access_tier
    and access_tier <= current_tier(auth.uid()));

commit;
