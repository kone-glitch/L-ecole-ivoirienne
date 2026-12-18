begin;

-- Le bénéficiaire et le titulaire du reçu sont deux identités indépendantes.
alter table public.examen_paiements
  add column payeur_id uuid references public.profiles(id) on delete set null;
update public.examen_paiements set payeur_id=eleve_id where payeur_id is null and eleve_id is not null;
create index examen_paiements_payeur_idx on public.examen_paiements(payeur_id);

-- L'exclusivité existante enfant/épreuve/édition/fournisseur vaut pour les deux payeurs.
create function public.examen_paiement_reserver(p_payeur uuid,p_eleve uuid,p_examen uuid,p_fournisseur text)
returns table (commande_id uuid,montant integer,nouveau boolean,etat_reservation text)
language plpgsql security definer set search_path = '' as $$
declare z public.quiz; c integer; a public.examen_paiements; cree uuid;
begin
  if p_fournisseur not in ('saspay','saspay_sandbox') then return; end if;
  select p.level_id into c from public.profiles p
    where p.id=p_eleve and p.role::text='student'
      and (p.id=p_payeur or (p.parent_id=p_payeur and exists
        (select 1 from public.profiles t where t.id=p_payeur and t.role::text='parent')))
    for update;
  if c is null then return; end if;
  select * into z from public.quiz where id=p_examen and published and level_id=c and giga
    and duree_minutes is not null and prix_unitaire_xof=200 and ouvre_le is not null and ferme_le>clock_timestamp()
    for share;
  if not found then return; end if;

  select * into a from public.examen_paiements p where p.eleve_id=p_eleve and p.quiz_id=p_examen and p.edition=z.ouvre_le
    and p.fournisseur=p_fournisseur and p.etat in ('en_cours','confirme');
  if found then
    if a.payeur_id=p_payeur then
      return query select a.id,a.montant_xof,false,a.etat;
    else
      -- Le bénéficiaire et son parent peuvent connaître l'état, jamais la commande du tiers.
      return query select null::uuid,a.montant_xof,false,a.etat;
    end if;
    return;
  end if;

  insert into public.examen_paiements(eleve_id,payeur_id,quiz_id,classe_id,matiere_id,edition,montant_xof,fournisseur)
    values(p_eleve,p_payeur,p_examen,z.level_id,z.subject_id,z.ouvre_le,z.prix_unitaire_xof,p_fournisseur) returning id into cree;
  return query select cree,z.prix_unitaire_xof,true,'en_cours'::text;
end;
$$;

-- Compatibilité en transition avec un ancien serveur élève ; ne renvoie jamais une commande parent.
create or replace function public.examen_paiement_commencer(p_eleve uuid,p_examen uuid,p_fournisseur text)
returns table (commande_id uuid,montant integer,nouveau boolean)
language sql security definer set search_path = '' as $$
  select r.commande_id,r.montant,r.nouveau
  from public.examen_paiement_reserver(p_eleve,p_eleve,p_examen,p_fournisseur) r
  where r.commande_id is not null;
$$;

-- Lecture du catalogue de cet enfant seulement. Ni corrigé, ni lien de dépôt, ni identifiant de paiement.
create function public.examens_achetables_parent(p_parent uuid,p_eleve uuid,p_fournisseur text)
returns table (examen uuid,titre text,ouvre timestamptz,ferme timestamptz,etat text)
language sql stable security definer set search_path = '' as $$
  select z.id,z.title,z.ouvre_le,z.ferme_le,
    case when a.etat='en_cours' and a.payeur_id=p_parent then 'mon_paiement'
      else coalesce(a.etat,'a_regler') end
  from public.profiles e join public.profiles t on t.id=e.parent_id and t.role::text='parent'
  join public.quiz z on z.level_id=e.level_id
  left join public.examen_paiements a on a.eleve_id=e.id and a.quiz_id=z.id and a.edition=z.ouvre_le
    and a.classe_id=z.level_id and a.matiere_id=z.subject_id and a.montant_xof=z.prix_unitaire_xof
    and a.fournisseur=p_fournisseur and a.etat in ('en_cours','confirme')
  where e.id=p_eleve and t.id=p_parent and e.role::text='student'
    and p_fournisseur in ('saspay','saspay_sandbox')
    and z.published and z.giga and z.prix_unitaire_xof=200 and z.duree_minutes is not null
    and z.ouvre_le is not null and z.ferme_le>now()
  order by z.ouvre_le,z.id
  limit 60;
$$;

revoke all on function public.examen_paiement_reserver(uuid,uuid,uuid,text),
  public.examens_achetables_parent(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.examen_paiement_reserver(uuid,uuid,uuid,text),
  public.examens_achetables_parent(uuid,uuid,text) to service_role;
commit;
