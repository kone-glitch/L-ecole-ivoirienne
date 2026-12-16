-- Retire de la vente les durées journalière et annuelle. Les abonnements déjà payés restent actifs.
update public.special_formules set active = false where nom in ('Standard, 1 jour', 'Premium, 1 jour', 'Standard, 1 an', 'Premium, 1 an');
