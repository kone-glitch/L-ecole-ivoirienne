-- Profils visuels locaux des tuteurs : le choix est administrable sans modifier le code.
-- Aucune attribution, règle, offre ou quota n'est modifié.
begin;

alter table public.ai_agents
  add column if not exists avatar_key text not null default 'teacher-green';

alter table public.ai_agents drop constraint if exists ai_agents_avatar_key_check;
alter table public.ai_agents add constraint ai_agents_avatar_key_check
  check (avatar_key in ('teacher-green', 'teacher-orange', 'sciences-blue', 'languages-purple', 'mentor-gold', 'concours-teal'));

update public.ai_agents set avatar_key = case id
  when 'athena' then 'teacher-green'
  when 'newton' then 'sciences-blue'
  when 'sofia' then 'teacher-orange'
  when 'hermes' then 'languages-purple'
  when 'orion' then 'mentor-gold'
  when 'nova' then 'mentor-gold'
  when 'victor' then 'concours-teal'
  when 'educa' then 'concours-teal'
  when 'naya' then 'sciences-blue'
  when 'auguste' then 'mentor-gold'
  when 'titan' then 'concours-teal'
  when 'spartan' then 'concours-teal'
  when 'sophia' then 'teacher-orange'
  when 'justin' then 'concours-teal'
  else avatar_key
end
where for_students;

grant update (avatar_key) on table public.ai_agents to service_role;

commit;


