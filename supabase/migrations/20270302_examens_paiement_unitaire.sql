begin;
-- Seuls les nouveaux grands examens sont tarifés, à 200 FCFA, jamais les examens blancs.
-- Aucune modification des abonnements ni des grands examens déjà programmés.
alter table public.quiz add column prix_unitaire_xof integer
  check (prix_unitaire_xof is null or (giga and duree_minutes is not null and prix_unitaire_xof = 200));
update public.quiz set prix_unitaire_xof=200 where giga and not published and ouvre_le is null;

create function public.examen_tarif_grand_defaut() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op='INSERT' then
    if new.giga then new.prix_unitaire_xof := 200; end if;
  elsif old.ouvre_le is null and new.giga is distinct from old.giga then
    new.prix_unitaire_xof := case when new.giga then 200 end;
  end if;
  return new;
end;
$$;
create trigger zz_examen_tarif_grand_defaut before insert or update of giga on public.quiz
  for each row execute function public.examen_tarif_grand_defaut();
revoke all on function public.examen_tarif_grand_defaut() from public, anon, authenticated;

-- Un achat est lié à l'identité, à la matière, à la classe et à l'édition de l'épreuve.
-- Une ancienne édition ne donne donc pas de droit sur un nouvel examen.
create table public.examen_paiements (
  id uuid primary key default gen_random_uuid(),
  eleve_id uuid references public.profiles(id) on delete set null,
  quiz_id uuid not null references public.quiz(id) on delete restrict,
  classe_id integer not null,
  matiere_id integer not null,
  edition timestamptz not null,
  montant_xof integer not null check (montant_xof = 200),
  fournisseur text not null check (fournisseur in ('saspay','saspay_sandbox')),
  ref_checkout uuid unique,
  ref_transaction uuid unique,
  etat text not null default 'en_cours' check (etat in ('en_cours','confirme','echec')),
  cree_le timestamptz not null default now(),
  confirme_le timestamptz,
  check (etat <> 'confirme' or (ref_checkout is not null and ref_transaction is not null and confirme_le is not null))
);
create unique index examen_paiements_une_commande on public.examen_paiements(eleve_id,quiz_id,edition,fournisseur)
  where etat in ('en_cours','confirme');
alter table public.examen_paiements enable row level security;
revoke all on table public.examen_paiements from public, anon, authenticated;
grant select, update on table public.examen_paiements to service_role;

create function public.examen_paiement_commencer(p_eleve uuid,p_examen uuid,p_fournisseur text)
returns table (commande_id uuid, montant integer, nouveau boolean)
language plpgsql security definer set search_path = '' as $$
declare z public.quiz; c integer; a public.examen_paiements; cree uuid;
begin
  if p_fournisseur not in ('saspay','saspay_sandbox') then return; end if;
  select p.level_id into c from public.profiles p where p.id=p_eleve and p.role::text='student' for update;
  if c is null then return; end if;
  select * into z from public.quiz where id=p_examen and published and level_id=c and duree_minutes is not null
    and prix_unitaire_xof is not null and ouvre_le is not null and ferme_le > clock_timestamp() for share;
  if not found then return; end if;
  select * into a from public.examen_paiements p where p.eleve_id=p_eleve and p.quiz_id=p_examen and p.edition=z.ouvre_le
    and p.fournisseur=p_fournisseur and p.etat in ('en_cours','confirme');
  if found then
    if a.fournisseur=p_fournisseur then return query select a.id,a.montant_xof,false; end if;
    return;
  end if;
  insert into public.examen_paiements(eleve_id,quiz_id,classe_id,matiere_id,edition,montant_xof,fournisseur)
    values(p_eleve,p_examen,z.level_id,z.subject_id,z.ouvre_le,z.prix_unitaire_xof,p_fournisseur) returning id into cree;
  return query select cree,z.prix_unitaire_xof,true;
end;
$$;

-- Seul le serveur, après vérification auprès du prestataire, confirme le montant de la commande.
-- Une référence ne peut appartenir qu'à une commande ; un succès est immuable et idempotent.
create function public.examen_paiement_confirmer(p_commande uuid,p_ref uuid,p_fournisseur text,p_montant integer,p_etat text,p_transaction uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if p_etat not in ('confirme','echec') or (p_etat='confirme' and p_transaction is null) then return false; end if;
  update public.examen_paiements a set etat=p_etat,ref_transaction=case when p_etat='confirme' then p_transaction end,
    confirme_le=case when p_etat='confirme' then now() end
    where a.id=p_commande and a.ref_checkout=p_ref and a.fournisseur=p_fournisseur and a.montant_xof=p_montant and a.etat='en_cours';
  get diagnostics n=row_count;
  return n=1 or exists(select 1 from public.examen_paiements a where a.id=p_commande and a.ref_checkout=p_ref
    and a.fournisseur=p_fournisseur and a.montant_xof=p_montant and a.etat=p_etat
    and (p_etat='echec' or a.ref_transaction=p_transaction));
end;
$$;

create function public.examen_paiement_acquis(p_eleve uuid,p_examen uuid,p_fournisseur text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.examen_paiements a join public.quiz z on z.id=a.quiz_id
    join public.profiles e on e.id=a.eleve_id
    where a.eleve_id=p_eleve and z.id=p_examen and a.edition=z.ouvre_le and a.classe_id=z.level_id and a.matiere_id=z.subject_id
      and e.role::text='student' and e.level_id=z.level_id and z.duree_minutes is not null
      and z.prix_unitaire_xof=a.montant_xof and a.fournisseur=p_fournisseur and a.etat='confirme');
$$;

create function public.examen_acces_sujet(p_eleve uuid,p_examen uuid,p_fournisseur text default 'saspay')
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.quiz z join public.profiles e on e.id=p_eleve and e.level_id=z.level_id
    where z.id=p_examen and z.published and z.duree_minutes is not null and z.ouvre_le<=now() and z.ferme_le>now()
      and e.role::text='student' and (
        (z.prix_unitaire_xof is null and public.examen_autorise(p_eleve,z.subject_id,z.offre))
        or (z.prix_unitaire_xof is not null and public.examen_paiement_acquis(p_eleve,p_examen,p_fournisseur))));
$$;

-- Ne jamais invalider un achat en modifiant une édition existante.
create function public.examen_paiement_figer_edition() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.ouvre_le is not null and old.prix_unitaire_xof is not null
    and (new.ouvre_le,new.level_id,new.subject_id,new.prix_unitaire_xof,new.giga,new.duree_minutes)
      is distinct from (old.ouvre_le,old.level_id,old.subject_id,old.prix_unitaire_xof,old.giga,old.duree_minutes)
  then raise exception 'Une épreuve payante programmée doit garder sa classe, son heure d’ouverture, sa durée et son prix.'; end if;
  if old.ouvre_le is not null and old.prix_unitaire_xof is distinct from new.prix_unitaire_xof
  then raise exception 'Le prix doit être fixé avant la première programmation.'; end if;
  return new;
end;
$$;
create trigger examen_paiement_figer_edition before update on public.quiz
  for each row execute function public.examen_paiement_figer_edition();

revoke all on function public.examen_paiement_commencer(uuid,uuid,text), public.examen_paiement_confirmer(uuid,uuid,text,integer,text,uuid),
  public.examen_paiement_acquis(uuid,uuid,text), public.examen_acces_sujet(uuid,uuid,text),
  public.examen_paiement_figer_edition() from public, anon, authenticated;
grant execute on function public.examen_paiement_commencer(uuid,uuid,text), public.examen_paiement_confirmer(uuid,uuid,text,integer,text,uuid),
  public.examen_paiement_acquis(uuid,uuid,text), public.examen_acces_sujet(uuid,uuid,text) to service_role;

create function public.examen_commencer_avec_paiement(p_student uuid, p_quiz uuid, p_fournisseur text)
returns table (status text, session_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_level integer;
  v_quiz public.quiz;
  v_sujet jsonb;
  v_id uuid;
begin
  -- Verrou sur l'élève : deux départs simultanés passent l'un après l'autre.
  select p.level_id into v_level from public.profiles p where p.id = p_student and p.role::text = 'student' for update;
  if not found then return query select 'introuvable', null::uuid; return; end if;

  perform public.examen_cloturer(p_student);
  select e.id into v_id from public.examen_sessions e where e.student_id = p_student and e.quiz_id = p_quiz and not e.termine;
  if found and exists(select 1 from public.quiz z where z.id=p_quiz and z.level_id=v_level and (
    z.prix_unitaire_xof is null or public.examen_paiement_acquis(p_student,p_quiz,p_fournisseur))) then
    return query select 'ok', v_id; return;
  end if;

  select * into v_quiz from public.quiz z
    where z.id = p_quiz and z.published and z.level_id = v_level and z.duree_minutes is not null and not z.giga;
  if not found then return query select 'introuvable', null::uuid; return; end if;
  if clock_timestamp() < v_quiz.ouvre_le or clock_timestamp() >= v_quiz.ferme_le then
    return query select 'ferme', null::uuid; return;
  end if;
  if not public.examen_acces_sujet(p_student, v_quiz.id, p_fournisseur) then
    return query select 'abonnement', null::uuid; return;
  end if;

  if exists (select 1 from public.examen_sessions e
    where e.student_id = p_student and e.quiz_id = p_quiz and e.started_at >= v_quiz.ouvre_le) then
    return query select 'rendue', null::uuid; return;
  end if;

  select jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'choix', q.choices, 'correct', q.correct_index,
      'explication', q.explanation, 'notion', q.notion, 'points', q.points, 'exercice', q.exercice) order by q.position, q.id)
    into v_sujet from public.quiz_questions q where q.quiz_id = p_quiz and q.published;
  if v_sujet is null then return query select 'introuvable', null::uuid; return; end if;

  insert into public.examen_sessions (student_id, quiz_id, titre, subject_id, sujet, started_at, ends_at, visible_le)
  values (p_student, p_quiz, v_quiz.title, v_quiz.subject_id, v_sujet, clock_timestamp(),
    least(clock_timestamp() + make_interval(mins => v_quiz.duree_minutes), v_quiz.ferme_le), v_quiz.ferme_le)
  returning id into v_id;
  return query select 'ok', v_id;
end;
$$;


create or replace function public.examen_commencer(p_student uuid,p_quiz uuid)
returns table(status text, session_id uuid) language sql security definer set search_path = '' as $$
  select * from public.examen_commencer_avec_paiement(p_student,p_quiz,'saspay');
$$;
revoke all on function public.examen_commencer_avec_paiement(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.examen_commencer_avec_paiement(uuid,uuid,text) to service_role;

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
    select p_user, 'examen:' || z.id || ':' || extract(epoch from z.ouvre_le)::bigint || ':' || e.id,
      case when z.giga then 'Giga examen : ' else 'Examen blanc : ' end || z.title,
      concat_ws(E'\n', case when e.enfant then 'Pour ' || e.full_name || '.' end,
        case when z.prix_unitaire_xof is null then 'L’accès à l’examen dépend de ton abonnement.'
          else 'Inscription à l’unité : ' || z.prix_unitaire_xof || ' FCFA. Connectez-vous pour l’inscription.' end,
        'Du ' || to_char(z.ouvre_le at time zone 'Africa/Abidjan', 'DD/MM/YYYY à HH24:MI')
        || ' au ' || to_char(z.ferme_le at time zone 'Africa/Abidjan', 'DD/MM/YYYY à HH24:MI') || '.'),
      case when e.enfant then '/parent/resultats?enfant=' || e.id else '/eleve/examens/' || z.id end
    from public.quiz z
    where z.published and z.duree_minutes is not null and z.ferme_le > now() and z.level_id = e.level_id
    on conflict (user_id, cle) do nothing;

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
create or replace function public.examen_notes_giga(p_quiz uuid, p_notes jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quiz public.quiz;
  v_eleve uuid;
  v_note numeric;
  l record;
begin
  select * into v_quiz from public.quiz z where z.id = p_quiz and z.giga and z.ouvre_le <= now() for update;
  if not found or jsonb_typeof(p_notes) is distinct from 'object' then return false; end if;
  for l in select key, value from jsonb_each_text(p_notes) loop
    v_eleve := l.key::uuid;
    if v_quiz.prix_unitaire_xof is not null and not public.examen_paiement_acquis(v_eleve,p_quiz,'saspay') then continue; end if;
    v_note := round(nullif(l.value, '')::numeric, 2);
    if v_note < 0 or v_note > 20 then raise exception 'Note invalide.'; end if;
    if v_note is null then
      delete from public.quiz_attempts where quiz_id = p_quiz and student_id = v_eleve and examen and created_at >= v_quiz.ouvre_le;
      continue;
    end if;
    update public.quiz_attempts set score = v_note
      where quiz_id = p_quiz and student_id = v_eleve and examen and created_at >= v_quiz.ouvre_le;
    if not found then
      insert into public.quiz_attempts (student_id, quiz_id, quiz_title, subject_id, score, total, examen, visible_le)
      select p.id, p_quiz, v_quiz.title, v_quiz.subject_id, v_note, 20, true,
        case when v_quiz.classement_le is null then 'infinity'::timestamptz else now() end
      from public.profiles p where p.id = v_eleve and p.role::text = 'student' and p.level_id = v_quiz.level_id;
    end if;
  end loop;
  return true;
end;
$$;
commit;
