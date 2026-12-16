delete from public.clair_propositions where origine = 'clair' and offre <> 'gratuit';
alter table public.clair_propositions add constraint clair_payant_par_fichier check (origine = 'fichier' or offre = 'gratuit');
