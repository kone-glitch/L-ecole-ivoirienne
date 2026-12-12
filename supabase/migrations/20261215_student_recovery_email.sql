-- Conserve l'identifiant élève indépendamment de son adresse email de récupération.
alter table public.profiles
  add column if not exists username text;

-- Les comptes élèves existants utilisent actuellement l'identifiant comme préfixe email.
update public.profiles as p
set username = lower(split_part(u.email, '@', 1))
from auth.users as u
where u.id = p.id
  and p.role::text = 'student'
  and p.username is null
  and u.email is not null
  and position('@' in u.email) > 1;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_student_username_format'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_student_username_format
      check (username is null or username ~ '^[a-z0-9._-]{3,30}$');
  end if;
end;
$$;

create unique index if not exists profiles_student_username_unique
  on public.profiles (username)
  where role::text = 'student' and username is not null;
