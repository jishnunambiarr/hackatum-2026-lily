-- Run with `supabase test db`. All accounts and questions are synthetic.
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000a1', 'teacher@example.test'),
  ('00000000-0000-4000-8000-0000000000a2', 'other-teacher@example.test'),
  ('00000000-0000-4000-8000-0000000000b1', 'student-one@example.test'),
  ('00000000-0000-4000-8000-0000000000b2', 'student-two@example.test'),
  ('00000000-0000-4000-8000-0000000000b3', 'student-three@example.test');
update public.profiles set role = 'professor' where email in ('teacher@example.test', 'other-teacher@example.test');
update public.profiles set role = 'student' where email like 'student-%@example.test';

insert into public.courses (id, owner, title) values
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-0000000000a1', 'Algorithms');
insert into public.assignments (id, owner, course_id, title) values
  ('22222222-2222-4222-8222-222222222222', '00000000-0000-4000-8000-0000000000a1', '11111111-1111-4111-8111-111111111111', 'Worksheet');
insert into public.submissions (assignment_id, student, answer, submitted_at)
  select '22222222-2222-4222-8222-222222222222', id, 'Synthetic answer', now() + interval '1 minute'
  from public.profiles where email like 'student-%@example.test';

do $$ begin
  for i in 1..3 loop
    perform public.record_usage('00000000-0000-4000-8000-0000000000b1', '22222222-2222-4222-8222-222222222222', 'study', 'guiding_question', 'why', null);
  end loop;
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}';
select is((select count(*) from public.assignment_usage('22222222-2222-4222-8222-222222222222')), 0::bigint,
  'three submissions and repeated help from one learner stay suppressed');

reset role;
do $$ begin
  perform public.record_usage('00000000-0000-4000-8000-0000000000b2', '22222222-2222-4222-8222-222222222222', 'study', 'guiding_question', 'why', null);
  perform public.record_usage('00000000-0000-4000-8000-0000000000b3', '22222222-2222-4222-8222-222222222222', 'study', 'guiding_question', 'why', null);
  perform public.record_usage('00000000-0000-4000-8000-0000000000b3', '22222222-2222-4222-8222-222222222222', 'study', 'guiding_question', 'notation', null);
end $$;
set local role authenticated;
select results_eq(
  $$select * from public.assignment_usage('22222222-2222-4222-8222-222222222222')$$,
  $$values ('study'::text, 'guiding_question'::text, 'why'::text, 3::bigint)$$,
  'only a qualifying aggregate is reported, with each contributor counted once');

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated"}';
select is((select count(*) from public.assignment_usage('22222222-2222-4222-8222-222222222222')), 0::bigint,
  'another instructor sees no aggregate');
select * from finish();
rollback;
