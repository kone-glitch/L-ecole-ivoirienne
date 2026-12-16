-- Retour en arrière de 20270125_special_systemes.sql. Remettre d'abord l'ancien code en ligne.
-- Les colonnes de réglage et les fonctions ajoutées restent : elles ne servent plus à rien et n'ouvrent rien.
begin;
alter policy resources_read on public.resources
  using (auth.uid() is not null and published
    and level_id = (select p.level_id from public.profiles p where p.id = auth.uid())
    and current_tier(auth.uid()) > 'gratuit'::public.access_tier
    and access_tier <= current_tier(auth.uid()));
-- Quiz, examens et cours du jour ouverts au Spécial ; bibliothèque et téléchargements fermés, comme avant.
update public.special_config set bibliotheque = false, telechargements = false, quiz_examens = true, cours_du_jour = true where singleton;
commit;
