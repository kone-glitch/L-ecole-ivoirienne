-- Le quiz d'une leçon s'ouvre et se ferme avec elle : publié quand tous les textes de la leçon le sont, retiré sinon.
-- Les examens (durée fixée) ne sont pas concernés.
create function public.quiz_suit_lecon() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.lecon_no is null or new.subject_id is null then return null; end if;
  update public.quiz z set published = new.published, updated_at = now()
  where z.level_id = new.level_id and z.subject_id = new.subject_id and z.lecon_no = new.lecon_no
    and z.duree_minutes is null and z.published is distinct from new.published
    and not exists (select 1 from public.resources r where r.level_id = new.level_id and r.subject_id = new.subject_id
      and r.lecon_no = new.lecon_no and r.published is distinct from new.published);
  return null;
end;
$$;
create trigger quiz_suit_lecon after update of published on public.resources
  for each row when (old.published is distinct from new.published) execute function public.quiz_suit_lecon();
revoke all on function public.quiz_suit_lecon() from public, anon, authenticated;
