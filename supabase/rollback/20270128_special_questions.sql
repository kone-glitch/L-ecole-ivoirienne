-- Retour en arrière de 20270128_special_questions.sql : seule la limite de l'offre générale compte de nouveau.
begin;
create or replace function public.questions_par_jour(p_student uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce((select l.ai_questions_per_day from public.tier_limits l where l.tier = public.current_tier(p_student)), 0);
$$;
create or replace function public.questions_compteur(p_student uuid)
returns public.access_tier language sql stable security definer set search_path = '' as $$ select public.current_tier(p_student); $$;
commit;
