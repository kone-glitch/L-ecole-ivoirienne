-- Clair devient privé : ses leçons Standard et Premium peuvent être proposées à la validation.
-- Les droits de lecture des élèves ne changent pas. À appliquer quand Clair privé est en ligne.
alter table public.clair_propositions drop constraint if exists clair_payant_par_fichier;
