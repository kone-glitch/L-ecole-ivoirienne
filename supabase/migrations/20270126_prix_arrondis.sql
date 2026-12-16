-- Grille de prix : montants ronds, et une année au prix de 8 mois (l'année scolaire en compte environ 9).
-- Frais ajoutés à la demande du propriétaire : 25 FCFA pour un jour, 30 pour une semaine, 70 pour un mois ou un an.
-- LEI Spécial, par matière, frais compris : 530 FCFA la semaine et 1 570 FCFA le mois. La vente reste fermée.
-- Un prix modifié entre-temps dans l'administration arrête tout : rien n'est écrasé. Les abonnements payés ne changent pas.
begin;

create temporary table grille (parcours text, tier text, period text, ancien integer, nouveau integer) on commit drop;
insert into grille values
  ('scolaire', 'standard', 'jour', 320, 300), ('scolaire', 'standard', 'semaine', 1020, 1000),
  ('scolaire', 'standard', 'mois', 3020, 3000), ('scolaire', 'standard', 'annee', 25020, 24000),
  ('scolaire', 'premium', 'jour', 520, 500), ('scolaire', 'premium', 'semaine', 1820, 1800),
  ('scolaire', 'premium', 'mois', 5020, 5000), ('scolaire', 'premium', 'annee', 45020, 40000),
  ('concours', 'standard', 'jour', 420, 400), ('concours', 'standard', 'semaine', 1520, 1500),
  ('concours', 'standard', 'mois', 4020, 4000), ('concours', 'standard', 'annee', 35020, 32000),
  ('concours', 'premium', 'jour', 720, 700), ('concours', 'premium', 'semaine', 2520, 2500),
  ('concours', 'premium', 'mois', 7020, 7000), ('concours', 'premium', 'annee', 60020, 56000),
  ('combine', 'standard', 'jour', 620, 600), ('combine', 'standard', 'semaine', 2020, 2000),
  ('combine', 'standard', 'mois', 5520, 5500), ('combine', 'standard', 'annee', 48020, 44000),
  ('combine', 'premium', 'jour', 1020, 1000), ('combine', 'premium', 'semaine', 3520, 3500),
  ('combine', 'premium', 'mois', 9520, 9500), ('combine', 'premium', 'annee', 84020, 76000);
update grille set nouveau = nouveau + case period when 'jour' then 25 when 'semaine' then 30 else 70 end;

do $$
declare n integer; m integer; k integer;
begin
  update public.plans p set price_xof = g.nouveau from grille g
    where g.parcours = 'scolaire' and g.tier = p.tier::text and g.period = p.period::text and g.ancien = p.price_xof;
  get diagnostics n = row_count;
  update public.plans_parcours p set price_xof = g.nouveau, updated_at = now() from grille g
    where g.parcours = p.parcours and g.tier = p.tier::text and g.period = p.period::text and g.ancien = p.price_xof;
  get diagnostics m = row_count;
  update public.special_tarifs t set prix_xof = x.nouveau
    from public.special_formules f, (values (7, 350, 530), (30, 1000, 1570)) x(duree, ancien, nouveau)
    where f.id = t.formule_id and f.duree_jours = x.duree and t.prix_xof = x.ancien and t.parcours = 'scolaire'
      and t.level_id is null and t.concours_id is null and t.specialite_id is null and t.subject_id is null;
  get diagnostics k = row_count;
  if n <> 8 or m <> 16 or k <> 2 then raise exception 'PRIX_DEJA_MODIFIES'; end if;
end $$;

commit;
