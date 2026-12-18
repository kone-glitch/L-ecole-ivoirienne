begin;

-- One visible, regular discovery assessment per lesson. Existing paid quizzes and exams are unaffected.
create unique index quiz_chrono_decouverte_lecon_unique on public.quiz(level_id,subject_id,lecon_no)
where published and chrono_secondes is not null and duree_minutes is null and not giga and offre='gratuit';

create function public.quiz_chrono_planifier_cloture() returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from pg_catalog.pg_extension where extname='pg_cron') then return false; end if;
  perform cron.schedule('quiz-chronos-cloture','* * * * *','select public.quiz_chrono_cloturer()');
  return exists(select 1 from cron.job where jobname='quiz-chronos-cloture' and active);
end
$$;

create function public.quiz_chrono_regler(p_quiz uuid,p_secondes integer,p_ouvre timestamptz,p_ferme timestamptz,p_gratuit boolean)
returns text language plpgsql security definer set search_path='' as $$
declare q public.quiz;
begin
  select * into q from public.quiz where id=p_quiz and duree_minutes is null and not giga for update;
  if not found then return 'introuvable'; end if;
  if q.lecon_no is null or not exists(select 1 from public.level_subjects ls where (ls.level_id,ls.subject_id)=(q.level_id,q.subject_id)) then
    return 'lecon';
  end if;
  if p_secondes is null or p_secondes not between 60 and 7200 or p_ouvre is null or p_ferme is null
      or p_ouvre>=p_ferme or p_ferme<=clock_timestamp()
      or p_ferme-p_ouvre<make_interval(secs=>p_secondes) then return 'dates'; end if;
  if exists(select 1 from public.quiz_chrono_sessions s where s.quiz_id=p_quiz) or exists(select 1 from public.quiz_attempts a where a.quiz_id=p_quiz) then return 'commence'; end if;
  if not exists(select 1 from public.quiz_questions a where a.quiz_id=p_quiz and a.published) then return 'questions'; end if;
  if not public.quiz_chrono_planifier_cloture() then return 'cloture'; end if;

  update public.quiz set chrono_secondes=p_secondes,ouvre_le=p_ouvre,ferme_le=p_ferme,
    offre=case when p_gratuit then 'gratuit'::public.access_tier
      when q.offre='gratuit' then 'standard'::public.access_tier else q.offre end,
    updated_at=clock_timestamp()
  where id=p_quiz;
  return 'ok';
exception when unique_violation then return 'double';
end
$$;

revoke all on function public.quiz_chrono_planifier_cloture(),public.quiz_chrono_regler(uuid,integer,timestamptz,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.quiz_chrono_planifier_cloture(),public.quiz_chrono_regler(uuid,integer,timestamptz,timestamptz,boolean) to service_role;

-- Seuls les quiz ordinaires chronométrés peuvent être gratuits.
alter table public.quiz drop constraint quiz_offre_check,
  add constraint quiz_offre_check check (offre::text in ('standard','premium')
    or (offre::text='gratuit' and chrono_secondes is not null and duree_minutes is null and not giga));

commit;
