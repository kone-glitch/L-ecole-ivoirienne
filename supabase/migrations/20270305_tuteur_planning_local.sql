begin;

-- Réservé au serveur. L'inscription des deux messages et le débit local réussissent ensemble.
create function public.enregistrer_planning_tuteur(
  p_student uuid, p_conversation uuid, p_question text, p_reponse text, p_tokens integer
) returns table(statut text, conversation uuid)
language plpgsql security definer set search_path = '' as $$
declare
  c uuid := p_conversation;
  v_statut text;
begin
  if coalesce(char_length(trim(p_question)),0) not between 3 and 220
    or coalesce(char_length(trim(p_reponse)),0) not between 3 and 850
    or p_tokens is null or p_tokens not between 1 and 256
    or not exists(select 1 from public.profiles p where p.id=p_student and p.role::text='student' and p.level_id is not null)
  then return query select 'indisponible'::text, null::uuid; return; end if;
  if c is not null then
    perform 1 from public.conversations v where v.id=c and v.student_id=p_student for update;
    if not found then return query select 'conversation'::text, null::uuid; return; end if;
    if exists(select 1 from public.messages m where m.conversation_id=c and m.role::text='user'
      and m.content=p_question and m.created_at>=clock_timestamp()-interval '3 seconds') then
      return query select 'ok'::text,c; return;
    end if;
  end if;
  v_statut:=public.consume_school_courtesy_tokens(p_student,p_tokens);
  if v_statut='legacy' then v_statut:=public.consume_ai_question(p_student); end if;
  if v_statut is distinct from 'ok' then return query select coalesce(v_statut,'indisponible'),c; return; end if;
  if c is null then
    insert into public.conversations(student_id,title) values(p_student,left(p_question,60)) returning id into c;
  end if;
  insert into public.messages(conversation_id,role,content) values(c,'user',p_question);
  insert into public.messages(conversation_id,role,content,created_at)
    values(c,'assistant',p_reponse,clock_timestamp());
  return query select 'ok'::text,c;
end;
$$;
revoke all on function public.enregistrer_planning_tuteur(uuid,uuid,text,text,integer) from public,anon,authenticated;
grant execute on function public.enregistrer_planning_tuteur(uuid,uuid,text,text,integer) to service_role;
notify pgrst,'reload schema';
commit;
