-- LEI Spécial : durées journalière et annuelle. Prix d'une matière validés par le propriétaire le 16 décembre 2026, frais compris.
-- Les formules, prix et abonnements existants ne changent pas. La vente est ouverte à part, dans l'administration.
begin;

insert into public.special_formules (nom, niveau, duree_jours, seances, minutes, questions_jour, avantages)
select x.nom, m.niveau, x.duree, x.seances, m.minutes, m.questions_jour, m.avantages
from (values ('Standard, 1 jour', 'Standard, 1 mois', 1, 1), ('Premium, 1 jour', 'Premium, 1 mois', 1, 1),
  ('Standard, 1 an', 'Standard, 1 mois', 365, 144), ('Premium, 1 an', 'Premium, 1 mois', 365, 144)) x(nom, modele, duree, seances)
  join public.special_formules m on m.nom = x.modele;

insert into public.special_tarifs (formule_id, parcours, prix_xof)
select f.id, 'scolaire', x.prix
from (values ('Standard, 1 jour', 225), ('Premium, 1 jour', 325), ('Standard, 1 an', 12070), ('Premium, 1 an', 20070)) x(nom, prix)
  join public.special_formules f on f.nom = x.nom;

do $$
begin
  if (select count(*) from public.special_tarifs t join public.special_formules f on f.id = t.formule_id
      where t.parcours = 'scolaire' and f.duree_jours in (1, 365)) <> 4 then
    raise exception 'TARIFS_SPECIAL_INCOMPLETS';
  end if;
end;
$$;

commit;
