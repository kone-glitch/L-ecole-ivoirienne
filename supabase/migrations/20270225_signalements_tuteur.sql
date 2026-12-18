begin;
-- Réutilise le type réel de messages.id (UUID ou entier suivant l’installation).
create table public.tutor_answer_reports as
  select m.id as message_id from public.messages m with no data;
alter table public.tutor_answer_reports
  alter column message_id set not null,
  add column id uuid not null default gen_random_uuid(),
  add column reason text not null check (reason in ('incorrect','inapproprie','donnees','autre')),
  add column created_at timestamptz not null default now(),
  add column reviewed_at timestamptz,
  add primary key (id),
  add unique (message_id),
  add foreign key (message_id) references public.messages(id) on delete cascade;

create index tutor_answer_reports_pending
  on public.tutor_answer_reports(created_at desc) where reviewed_at is null;
alter table public.tutor_answer_reports enable row level security;
revoke all on public.tutor_answer_reports from public, anon, authenticated, service_role;
grant select, update(reviewed_at) on public.tutor_answer_reports to service_role;

create function public.signaler_reponse_tuteur(p_student uuid, p_conversation uuid, p_message text, p_reason text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare cible public.messages.id%type;
begin
  if p_reason is null or p_reason not in ('incorrect','inapproprie','donnees','autre')
    or p_message is null or char_length(p_message) not between 1 and 36 then
    return false;
  end if;
  select m.id into cible from public.messages m
    join public.conversations c on c.id = m.conversation_id
    join public.profiles p on p.id = c.student_id
    where c.id = p_conversation and c.student_id = p_student
      and p.role::text = 'student' and p.level_id is not null
      and m.id::text = p_message and m.role::text = 'assistant'
    for key share of m;
  if not found then return false; end if;
  insert into public.tutor_answer_reports(message_id, reason) values (cible, p_reason)
    on conflict (message_id) do nothing;
  return true;
end;
$$;
revoke all on function public.signaler_reponse_tuteur(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.signaler_reponse_tuteur(uuid,uuid,text,text) to service_role;
notify pgrst, 'reload schema';
commit;
