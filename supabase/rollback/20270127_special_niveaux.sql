-- Retour en arrière de 20270127_special_niveaux.sql. Remettre d'abord l'ancien code en ligne.
-- Les formules Premium sont retirées de la vente. Les droits déjà payés et les colonnes restent.
begin;
update public.special_formules set active = false where niveau = 'premium';
commit;
