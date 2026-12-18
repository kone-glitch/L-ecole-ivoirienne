begin;
alter table public.quiz
  add column edition_paiement timestamptz,
  add column paiements_verrouilles boolean not null default false,
  add column paiements_fin timestamptz;
do $$
declare c name;
begin
  select conname into strict c from pg_constraint where conrelid='public.quiz'::regclass
    and contype='c' and pg_get_constraintdef(oid) like '%prix_unitaire_xof%'
    and pg_get_constraintdef(oid) like '%200%';
  execute format('alter table public.quiz drop constraint %I',c);
end;
$$;
alter table public.examen_paiements drop constraint examen_paiements_montant_xof_check,
  add constraint examen_paiements_montant_xof_check check (montant_xof in (200,250));

-- Identifiant stable de cette épreuve : une édition réellement nouvelle reçoit un nouvel identifiant quiz.
create or replace function public.examen_paiement_figer_edition() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.prix_unitaire_xof is not null then
    if old.ouvre_le is not null and
      (new.level_id,new.subject_id,new.giga,new.duree_minutes)
      is distinct from (old.level_id,old.subject_id,old.giga,old.duree_minutes) then
      raise exception 'Faites une nouvelle épreuve pour modifier la classe, la matière ou la durée.';
    end if;
    if old.ouvre_le is not null and (new.ouvre_le is null or new.prix_unitaire_xof is null) then
      raise exception 'Une épreuve tarifée et programmée conserve son identité.';
    end if;
    new.edition_paiement := coalesce(old.edition_paiement,old.ouvre_le,new.ouvre_le);
  elsif old.ouvre_le is not null and new.prix_unitaire_xof is not null then
    raise exception 'Le prix doit être fixé avant la première programmation.';
  end if;
  return new;
end;
$$;

update public.quiz set prix_unitaire_xof=250 where prix_unitaire_xof=200;
alter table public.quiz add constraint quiz_prix_unitaire_xof_check check
  (prix_unitaire_xof is null or (giga and duree_minutes is not null and prix_unitaire_xof=250));

create or replace function public.examen_tarif_grand_defaut() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op='INSERT' then
    if new.giga then new.prix_unitaire_xof := 250; end if;
  elsif old.ouvre_le is null and new.giga is distinct from old.giga then
    new.prix_unitaire_xof := case when new.giga then 250 end;
  end if;
  return new;
end;
$$;

-- Sur une fenêtre de composition commune, par défaut les inscriptions ferment après dix minutes.
create function public.examen_paiements_ouverts(z public.quiz,t timestamptz)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(z.published and z.giga and z.prix_unitaire_xof=250 and
    not z.paiements_verrouilles and z.ferme_le is not null and z.ouvre_le <= t and
    t < least(z.ferme_le,coalesce(z.paiements_fin,z.ouvre_le+interval '10 minutes')),false)
$$;
create or replace function public.examen_paiement_reserver(p_payeur uuid,p_eleve uuid,p_examen uuid,p_fournisseur text)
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
    and duree_minutes is not null and prix_unitaire_xof=250 and ouvre_le is not null
    for share;
  if not found then return; end if;

  select * into a from public.examen_paiements p where p.eleve_id=p_eleve and p.quiz_id=p_examen and p.edition=z.edition_paiement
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

  if not public.examen_paiements_ouverts(z,clock_timestamp()) then return; end if;

  insert into public.examen_paiements(eleve_id,payeur_id,quiz_id,classe_id,matiere_id,edition,montant_xof,fournisseur)
    values(p_eleve,p_payeur,p_examen,z.level_id,z.subject_id,z.edition_paiement,z.prix_unitaire_xof,p_fournisseur) returning id into cree;
  return query select cree,z.prix_unitaire_xof,true,'en_cours'::text;
end;
$$;
create or replace function public.examen_paiement_acquis(p_eleve uuid,p_examen uuid,p_fournisseur text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.examen_paiements a join public.quiz z on z.id=a.quiz_id
    join public.profiles e on e.id=a.eleve_id
    where a.eleve_id=p_eleve and z.id=p_examen and a.edition=z.edition_paiement and a.classe_id=z.level_id and a.matiere_id=z.subject_id
      and e.role::text='student' and e.level_id=z.level_id and z.duree_minutes is not null
      and z.prix_unitaire_xof=250 and a.montant_xof in (200,250) and a.fournisseur=p_fournisseur and a.etat='confirme');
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
    and z.published and z.giga and z.prix_unitaire_xof=250 and z.duree_minutes is not null
    and z.ouvre_le is not null and z.ferme_le>now()
  order by z.ouvre_le,z.id
  limit 60;
$$;

-- Dernière autorisation juste avant de créer/représenter une session distante.
-- Une commande ancienne conserve son montant et peut toujours être rapprochée indépendamment.
create function public.examen_paiement_peut_continuer(p_commande uuid,p_payeur uuid)
returns boolean language sql volatile security definer set search_path = '' as $$
  select exists (
    select 1 from public.examen_paiements a join public.quiz z on z.id=a.quiz_id
      join public.profiles e on e.id=a.eleve_id
    where a.id=p_commande and a.payeur_id=p_payeur and a.etat='en_cours'
      and e.role::text='student' and e.level_id=z.level_id and a.classe_id=z.level_id
      and a.matiere_id=z.subject_id and a.edition=z.edition_paiement
      and (e.id=p_payeur or (e.parent_id=p_payeur and exists
        (select 1 from public.profiles t where t.id=p_payeur and t.role::text='parent')))
      and public.examen_paiements_ouverts(z,clock_timestamp())
  )
$$;

-- Reprogrammer la même édition n'altère aucune commande, note ni minuterie en cours.
create function public.examen_paiement_programmer(p_id uuid,p_ouvre timestamptz,p_ferme timestamptz,
  p_fin timestamptz,p_verrouille boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare z public.quiz;
begin
  select * into z from public.quiz where id=p_id and giga and prix_unitaire_xof=250 for update;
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
revoke all on function public.examen_paiements_ouverts(public.quiz,timestamptz),public.examen_paiement_peut_continuer(uuid,uuid),
  public.examens_achetables_parent_v2(uuid,uuid,text),public.examen_paiement_programmer(uuid,timestamptz,timestamptz,timestamptz,boolean)
  from public, anon, authenticated;
grant execute on function public.examen_paiement_peut_continuer(uuid,uuid),public.examens_achetables_parent_v2(uuid,uuid,text),
  public.examen_paiement_programmer(uuid,timestamptz,timestamptz,timestamptz,boolean) to service_role;
create or replace function public.messages_non_lus(p_user uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare e record;
begin
  for e in select p.id, p.level_id, p.id <> p_user as enfant, split_part(coalesce(p.full_name, 'Votre enfant'), ' ', 1) as prenom, p.full_name
    from public.profiles p where p.role::text = 'student' and p.level_id is not null and (p.id = p_user or p.parent_id = p_user)
  loop
    insert into public.boite_messages (user_id, cle, titre, texte, lien)
    select p_user, 'examen:' || z.id || ':' || extract(epoch from coalesce(z.edition_paiement,z.ouvre_le))::bigint || ':' || e.id,
      case when z.giga then 'Giga examen : ' else 'Examen blanc : ' end || z.title,
      concat_ws(E'\n', case when e.enfant then 'Pour ' || e.full_name || '.' end,
        case when z.prix_unitaire_xof is null then 'L’accès à l’examen dépend de ton abonnement.'
          else 'Nouvelles inscriptions à l’unité : ' || z.prix_unitaire_xof || ' FCFA. Vérifiez les horaires et la disponibilité sur le site.' end,
        'Du ' || to_char(z.ouvre_le at time zone 'Africa/Abidjan', 'DD/MM/YYYY à HH24:MI')
        || ' au ' || to_char(z.ferme_le at time zone 'Africa/Abidjan', 'DD/MM/YYYY à HH24:MI') || '.'),
      case when e.enfant and z.prix_unitaire_xof is not null then '/parent/examens?enfant=' || e.id
        when e.enfant then '/parent/resultats?enfant=' || e.id else '/eleve/examens/' || z.id end
    from public.quiz z
    where z.published and z.duree_minutes is not null and z.ferme_le > now() and z.level_id = e.level_id
    on conflict (user_id, cle) do update set titre=excluded.titre,texte=excluded.texte,lien=excluded.lien
      where (boite_messages.titre,boite_messages.texte,boite_messages.lien) is distinct from (excluded.titre,excluded.texte,excluded.lien);

    if not e.enfant then
      insert into public.boite_messages (user_id, cle, titre, texte, lien)
      select p_user, 'quiz:' || z.id,
        case when z.devoir then 'Nouveau devoir : ' else 'Nouveau quiz : ' end || z.title,
        case when z.devoir then 'Le devoir est disponible selon ton abonnement.' else 'Matière : ' || s.name || '.' end,
        case when z.devoir then '/eleve/quiz?type=devoirs' else '/eleve/quiz/' || z.id end
      from public.quiz z join public.subjects s on s.id = z.subject_id
      where z.published and z.duree_minutes is null and z.updated_at > now() - interval '14 days' and z.level_id = e.level_id
        and (z.devoir or public.examen_autorise(e.id, z.subject_id, z.offre))
        and not exists (select 1 from public.quiz_attempts a where a.quiz_id = z.id and a.student_id = e.id)
      on conflict (user_id, cle) do nothing;
    end if;

    -- Seulement après la fermeture de l'examen, ou l'envoi des notes pour un giga examen.
    insert into public.boite_messages (user_id, cle, titre, texte, lien, created_at)
    select p_user, 'resultat:' || a.id, 'Résultat disponible : ' || coalesce(a.quiz_title, 'Examen blanc'),
      case when e.enfant then 'La note de ' || e.full_name || ' est dans son carnet de notes.' else 'Ta note et ton rang sont arrivés.' end,
      case when e.enfant then '/parent/resultats?enfant=' || e.id else '/eleve/quiz/resultat/' || a.id end, a.visible_le
    from public.quiz_attempts a
    where a.student_id = e.id and a.examen and a.visible_le <= now() and a.visible_le > now() - interval '60 days'
    on conflict (user_id, cle) do nothing;

    insert into public.boite_messages (user_id, cle, titre, texte, lien, created_at)
    select p_user, 'recompense:' || r.id,
      case when e.enfant then e.prenom || ' a fini premier du classement' else 'Bravo, tu as fini premier du classement !' end,
      'Cadeau : ' || r.jours || ' jour(s) de l’offre ' || case when r.offre::text = 'premium' then 'Premium' else 'Standard' end
        || ', jusqu’au ' || to_char(r.fin at time zone 'Africa/Abidjan', 'DD/MM/YYYY') || '.',
      case when e.enfant then '/parent' else '/eleve/classement' end, r.periode_fin
    from public.classement_recompenses r where r.student_id = e.id
    on conflict (user_id, cle) do nothing;
  end loop;
  return (select count(*) from public.boite_messages b where b.user_id = p_user and b.lu_le is null);
end;
$$;
commit;
