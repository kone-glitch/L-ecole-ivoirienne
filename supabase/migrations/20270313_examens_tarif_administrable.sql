begin;

alter table public.quiz drop constraint quiz_prix_unitaire_xof_check,
  add constraint quiz_prix_unitaire_xof_check
    check (prix_unitaire_xof is null or (giga and duree_minutes is not null and prix_unitaire_xof in (200,250)));

create or replace function public.examen_paiements_ouverts(z public.quiz,t timestamptz)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(z.published and z.giga and z.prix_unitaire_xof in (200,250) and
    not z.paiements_verrouilles and z.ferme_le is not null and z.ouvre_le <= t and
    t < least(z.ferme_le,coalesce(z.paiements_fin,z.ouvre_le+interval '10 minutes')),false)
$$;
create or replace function public.examen_paiement_reserver_prix(p_payeur uuid,p_eleve uuid,p_examen uuid,p_fournisseur text,p_tarif_affiche integer)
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
    and duree_minutes is not null and prix_unitaire_xof in (200,250) and ouvre_le is not null
    for share;
  if not found then return; end if;

  select * into a from public.examen_paiements p where p.eleve_id=p_eleve and p.quiz_id=p_examen and p.edition=z.edition_paiement
    and p.fournisseur=p_fournisseur and p.etat in ('en_cours','confirme');
  if found then
    if p_tarif_affiche is not null and a.montant_xof <> p_tarif_affiche then return; end if;
    if a.payeur_id=p_payeur then
      return query select a.id,a.montant_xof,false,a.etat;
    else
      -- Le bénéficiaire et son parent peuvent connaître l'état, jamais la commande du tiers.
      return query select null::uuid,a.montant_xof,false,a.etat;
    end if;
    return;
  end if;

  if p_tarif_affiche is not null and p_tarif_affiche <> z.prix_unitaire_xof then return; end if;
  if not public.examen_paiements_ouverts(z,clock_timestamp()) then return; end if;

  insert into public.examen_paiements(eleve_id,payeur_id,quiz_id,classe_id,matiere_id,edition,montant_xof,fournisseur)
    values(p_eleve,p_payeur,p_examen,z.level_id,z.subject_id,z.edition_paiement,z.prix_unitaire_xof,p_fournisseur) returning id into cree;
  return query select cree,z.prix_unitaire_xof,true,'en_cours'::text;
end;
$$;
-- Compatibilité des appels internes précédents. Aucun montant de commande ne vient du navigateur.
create or replace function public.examen_paiement_reserver(p_payeur uuid,p_eleve uuid,p_examen uuid,p_fournisseur text)
returns table (commande_id uuid,montant integer,nouveau boolean,etat_reservation text)
language sql security definer set search_path = '' as $$
  select * from public.examen_paiement_reserver_prix(p_payeur,p_eleve,p_examen,p_fournisseur,null)
$$;

create or replace function public.examen_paiement_acquis(p_eleve uuid,p_examen uuid,p_fournisseur text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.examen_paiements a join public.quiz z on z.id=a.quiz_id
    join public.profiles e on e.id=a.eleve_id
    where a.eleve_id=p_eleve and z.id=p_examen and a.edition=z.edition_paiement and a.classe_id=z.level_id and a.matiere_id=z.subject_id
      and e.role::text='student' and e.level_id=z.level_id and z.duree_minutes is not null
      and z.prix_unitaire_xof in (200,250) and a.montant_xof in (200,250) and a.fournisseur=p_fournisseur and a.etat='confirme');
$$;
create or replace function public.examens_achetables_parent_v2(p_parent uuid,p_eleve uuid,p_fournisseur text)
returns table (examen uuid,titre text,ouvre timestamptz,ferme timestamptz,etat text,montant integer,paiements_ouverts boolean,paiements_fin timestamptz)
language sql stable security definer set search_path = '' as $$
  select z.id,z.title,z.ouvre_le,z.ferme_le,
    case when a.etat='en_cours' and a.payeur_id=p_parent then 'mon_paiement'
      else coalesce(a.etat,'a_regler') end, coalesce(a.montant_xof,z.prix_unitaire_xof),
    public.examen_paiements_ouverts(z,now()),least(z.ferme_le,coalesce(z.paiements_fin,z.ouvre_le+interval '10 minutes'))
  from public.profiles e join public.profiles t on t.id=e.parent_id and t.role::text='parent'
  join public.quiz z on z.level_id=e.level_id
  left join public.examen_paiements a on a.eleve_id=e.id and a.quiz_id=z.id and a.edition=z.edition_paiement
    and a.classe_id=z.level_id and a.matiere_id=z.subject_id
    and a.fournisseur=p_fournisseur and a.etat in ('en_cours','confirme')
  where e.id=p_eleve and t.id=p_parent and e.role::text='student'
    and p_fournisseur in ('saspay','saspay_sandbox')
    and z.published and z.giga and z.prix_unitaire_xof in (200,250) and z.duree_minutes is not null
    and z.ouvre_le is not null and z.ferme_le>now()
  order by z.ouvre_le,z.id
  limit 60;
$$;
create or replace function public.examen_paiement_programmer(p_id uuid,p_ouvre timestamptz,p_ferme timestamptz,
  p_fin timestamptz,p_verrouille boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare z public.quiz;
begin
  select * into z from public.quiz where id=p_id and giga and prix_unitaire_xof in (200,250) for update;
  if not found or p_verrouille is null then return false; end if;
  -- Ne pas changer par inadvertance les secondes non affichées par le formulaire.
  if date_trunc('minute',z.ouvre_le)=p_ouvre then p_ouvre:=z.ouvre_le; end if;
  if date_trunc('minute',z.ferme_le)=p_ferme then p_ferme:=z.ferme_le; end if;
  if date_trunc('minute',z.paiements_fin)=p_fin then p_fin:=z.paiements_fin; end if;
  -- Sans modification de la programmation, autoriser le verrou sur une épreuve terminée.
  if p_ouvre is distinct from z.ouvre_le or p_ferme is distinct from z.ferme_le or p_fin is distinct from z.paiements_fin then
    if p_ouvre is null or p_ferme is null or p_ferme<=greatest(p_ouvre,clock_timestamp())
      or p_ferme < p_ouvre + make_interval(mins => z.duree_minutes)
      or (p_fin is not null and (p_fin<=p_ouvre or p_fin>p_ferme))
      or (z.ouvre_le is not null and z.ferme_le<=clock_timestamp()) then return false; end if;
  end if;
  update public.quiz set ouvre_le=p_ouvre,ferme_le=p_ferme,paiements_fin=p_fin,paiements_verrouilles=p_verrouille
    where id=p_id;
  return true;
end;
$$;

-- L'admin change le tarif des futures réservations sans modifier ni recréer leurs commandes historiques.
create function public.examen_tarif_administrer(p_quiz uuid,p_tarif integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if p_tarif is null or p_tarif not in (200,250) then return false; end if;
  update public.quiz set prix_unitaire_xof=p_tarif
    where id=p_quiz and giga and duree_minutes is not null and prix_unitaire_xof is not null
      and (ferme_le is null or ferme_le>clock_timestamp());
  get diagnostics n=row_count;
  return n=1;
end;
$$;
revoke all on function public.examen_tarif_administrer(uuid,integer),
  public.examen_paiement_reserver_prix(uuid,uuid,uuid,text,integer) from public, anon, authenticated;
grant execute on function public.examen_tarif_administrer(uuid,integer),
  public.examen_paiement_reserver_prix(uuid,uuid,uuid,text,integer) to service_role;
commit;
