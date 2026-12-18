-- Examen blanc rédigé : type explicite, sans emprunter le parcours Grand examen/WhatsApp.
begin;

create table public.examens_rediges (
  quiz_id uuid primary key references public.quiz(id) on delete cascade,
  sujet text not null check(char_length(trim(sujet)) between 120 and 20000)
);
create table public.examens_rediges_copies (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.examens_rediges(quiz_id) on delete restrict,
  student_id uuid not null references public.profiles(id) on delete cascade,
  sujet text not null,
  copie text not null default '' check(char_length(copie) <= 18000),
  revision int not null default 0 check(revision >= 0),
  commence_le timestamptz not null,
  expire_le timestamptz not null,
  visible_le timestamptz not null,
  rendu_le timestamptz,
  attempt_id uuid references public.quiz_attempts(id) on delete set null,
  unique(quiz_id,student_id)
);
alter table public.examens_rediges enable row level security;
alter table public.examens_rediges_copies enable row level security;
revoke all on public.examens_rediges, public.examens_rediges_copies from public, anon, authenticated;
grant select on public.examens_rediges,public.examens_rediges_copies to service_role;

-- Un ancien formulaire de quiz ne peut pas convertir ce format ou déplacer sa classe.
create function public.examen_redige_proteger_format() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.examens_rediges where quiz_id=old.id) and (
    new.giga or new.duree_minutes is null or new.level_id is distinct from old.level_id
    or new.subject_id is distinct from old.subject_id
  ) then raise exception 'Examen rédigé : format et classe immuables.'; end if;
  return new;
end;
$$;
revoke all on function public.examen_redige_proteger_format() from public,anon,authenticated;
create trigger examen_redige_proteger_format before update of giga,duree_minutes,level_id,subject_id on public.quiz
for each row execute function public.examen_redige_proteger_format();

-- Point d’intégration du paiement unitaire. Dans ce lot isolé, aucun droit existant ne change.
create function public.examen_redige_acces(p_student uuid,p_quiz uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.quiz q
    join public.examens_rediges r on r.quiz_id=q.id
    join public.profiles p on p.id=p_student and p.role::text='student' and p.level_id=q.level_id
    where q.id=p_quiz and q.published and q.duree_minutes is not null and not q.giga
      and public.examen_autorise(p_student,q.subject_id,q.offre)
  );
$$;

create function public.examen_redige_creer(
  p_titre text,p_niveau int,p_matiere int,p_minutes int,p_offre public.access_tier,p_sujet text
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
  if char_length(trim(coalesce(p_titre,''))) not between 3 and 120 then return null; end if;
  if p_minutes is null or p_minutes not between 5 and 720 or p_offre is null or p_offre::text not in ('standard','premium') then return null; end if;
  if char_length(trim(coalesce(p_sujet,''))) not between 120 and 20000 then return null; end if;
  if not exists(select 1 from public.level_subjects s where s.level_id=p_niveau and s.subject_id=p_matiere) then return null; end if;
  insert into public.quiz(title,level_id,subject_id,duree_minutes,giga,offre,published)
    values(trim(p_titre),p_niveau,p_matiere,p_minutes,false,p_offre,false) returning id into v_id;
  insert into public.examens_rediges values(v_id,trim(p_sujet));
  return v_id;
end;
$$;

create function public.examen_redige_lancer(
  p_quiz uuid,p_ouvre timestamptz,p_ferme timestamptz,p_communique text
) returns boolean language plpgsql security definer set search_path='' as $$
declare v_q public.quiz;
begin
  select q.* into v_q from public.quiz q join public.examens_rediges m on m.quiz_id=q.id
    where q.id=p_quiz and not q.giga and q.duree_minutes is not null for update of q;
  if not found or v_q.published or p_ouvre is null or p_ferme is null
    or p_ferme <= clock_timestamp() or p_ferme < p_ouvre+make_interval(mins=>v_q.duree_minutes)
    or char_length(coalesce(p_communique,''))>1500
    or exists(select 1 from public.examens_rediges_copies c where c.quiz_id=p_quiz) then return false;
  end if;
  update public.quiz set published=true, ouvre_le=p_ouvre, ferme_le=p_ferme, communique=nullif(trim(p_communique),''),
      updated_at=now() where id=p_quiz;
  return true;
end;
$$;

create function public.examen_redige_commencer(p_student uuid,p_quiz uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_q public.quiz; v_sujet text; v_id uuid; v_debut timestamptz;
begin
  if not public.examen_redige_acces(p_student,p_quiz) then return null; end if;
  select q.* into v_q from public.quiz q where q.id=p_quiz for share of q;
  select r.sujet into v_sujet from public.examens_rediges r where r.quiz_id=p_quiz;
  if v_sujet is null then return null; end if;
  select id into v_id from public.examens_rediges_copies c where c.quiz_id=p_quiz and c.student_id=p_student;
  if found then return v_id; end if;
  v_debut:=clock_timestamp();
  if not v_q.published or v_q.ouvre_le is null or v_q.ferme_le is null
    or v_debut<v_q.ouvre_le or v_debut>=v_q.ferme_le then return null; end if;
  insert into public.examens_rediges_copies(quiz_id,student_id,sujet,commence_le,expire_le,visible_le)
    values(p_quiz,p_student,v_sujet,v_debut,least(v_debut+make_interval(mins=>v_q.duree_minutes),v_q.ferme_le),v_q.ferme_le)
    on conflict(quiz_id,student_id) do nothing returning id into v_id;
  if v_id is null then select id into v_id from public.examens_rediges_copies c where c.quiz_id=p_quiz and c.student_id=p_student; end if;
  return v_id;
end;
$$;

-- Pas de marge de dépassement et pas d'écrasement si une autre connexion a enregistré entre-temps.
create function public.examen_redige_sauver(
  p_student uuid,p_id uuid,p_revision int,p_copie text,p_rendre boolean
) returns text language plpgsql security definer set search_path='' as $$
declare v_c public.examens_rediges_copies; v_maintenant timestamptz;
begin
  select * into v_c from public.examens_rediges_copies where id=p_id and student_id=p_student for update;
  if not found or not public.examen_redige_acces(p_student,v_c.quiz_id) then return 'introuvable'; end if;
  v_maintenant:=clock_timestamp();
  if v_c.rendu_le is not null or v_c.expire_le<=v_maintenant then return 'rendu'; end if;
  if v_c.revision is distinct from p_revision then return 'conflit'; end if;
  if p_copie is null or char_length(p_copie)>18000 or p_rendre is null then return 'invalide'; end if;
  if p_rendre and trim(p_copie)='' then return 'vide'; end if;
  update public.examens_rediges_copies set copie=p_copie,revision=revision+1,
    rendu_le=case when p_rendre then v_maintenant end where id=p_id;
  return 'ok';
end;
$$;

-- Une copie expirée est automatiquement figée, même sans onglet ouvert. L'enseignant reste seul à noter.
create function public.examen_redige_noter(p_id uuid,p_note numeric) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_c public.examens_rediges_copies; v_q public.quiz; v_id uuid;
begin
  if p_note is null or p_note not between 0 and 20 or p_note<>round(p_note,2) then return null; end if;
  select * into v_c from public.examens_rediges_copies where id=p_id for update;
  if not found or clock_timestamp()<v_c.visible_le or trim(v_c.copie)='' then return null; end if;
  if v_c.attempt_id is not null then
    update public.quiz_attempts set score=p_note where id=v_c.attempt_id returning id into v_id;
    if v_id is not null then return v_id; end if;
  end if;
  select * into v_q from public.quiz where id=v_c.quiz_id;
  if not found or v_q.giga or v_q.duree_minutes is null then return null; end if;
  insert into public.quiz_attempts(student_id,quiz_id,quiz_title,subject_id,score,total,examen,created_at,duree_secondes,visible_le)
    values(v_c.student_id,v_q.id,v_q.title,v_q.subject_id,p_note,20,true,coalesce(v_c.rendu_le,v_c.expire_le),
      greatest(0,ceil(extract(epoch from coalesce(v_c.rendu_le,v_c.expire_le)-v_c.commence_le)))::int,v_c.visible_le)
    returning id into v_id;
  update public.examens_rediges_copies set attempt_id=v_id,rendu_le=coalesce(rendu_le,expire_le) where id=p_id;
  return v_id;
end;
$$;

revoke all on function public.examen_redige_acces(uuid,uuid),
  public.examen_redige_creer(text,int,int,int,public.access_tier,text),
  public.examen_redige_lancer(uuid,timestamptz,timestamptz,text),
  public.examen_redige_commencer(uuid,uuid),public.examen_redige_sauver(uuid,uuid,int,text,boolean),
  public.examen_redige_noter(uuid,numeric) from public,anon,authenticated;
grant execute on function public.examen_redige_acces(uuid,uuid),
  public.examen_redige_creer(text,int,int,int,public.access_tier,text),
  public.examen_redige_lancer(uuid,timestamptz,timestamptz,text),
  public.examen_redige_commencer(uuid,uuid),public.examen_redige_sauver(uuid,uuid,int,text,boolean),
  public.examen_redige_noter(uuid,numeric) to service_role;

commit;
