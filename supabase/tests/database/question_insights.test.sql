-- Run with `supabase test db` against a local stack. Uses synthetic accounts only.
-- Covers who can pull lecture_questions for the professor dashboard.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into public.admin_emails (email) values ('admin@example.test');
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin@example.test'),
  ('00000000-0000-4000-8000-0000000000b1', 'owner@example.test'),
  ('00000000-0000-4000-8000-0000000000b2', 'other-prof@example.test'),
  ('00000000-0000-4000-8000-0000000000c1', 'student@example.test');
update public.profiles set role = 'professor'
  where email in ('owner@example.test', 'other-prof@example.test');
update public.profiles set role = 'student' where email = 'student@example.test';

insert into public.lectures (id, owner, title, video_type, video_bytes, published_at) values
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-0000000000b1',
   'Shortest paths', 'video/mp4', 1000, now());

-- What the recording backend writes with the service role.
insert into public.lecture_questions
  (lecture_id, learner_key, at_sec, topic, question_tag, follow_up) values
  ('11111111-1111-4111-8111-111111111111', encode(extensions.gen_random_bytes(32), 'hex'), 754.2,
   'Dijkstra relaxation', 'Why relaxation can lower a distance', false),
  ('11111111-1111-4111-8111-111111111111', encode(extensions.gen_random_bytes(32), 'hex'), 760,
   'Dijkstra relaxation', null, true);

select throws_ok(
  $$ insert into public.lecture_questions (lecture_id, learner_key, at_sec)
     values ('99999999-9999-4999-8999-999999999999', encode(extensions.gen_random_bytes(32), 'hex'), 1) $$,
  '23503', null,
  'a question for an unknown lecture is rejected'
);
select throws_ok(
  $$ insert into public.lecture_questions (lecture_id, learner_key, at_sec, question_tag)
     values ('11111111-1111-4111-8111-111111111111', encode(extensions.gen_random_bytes(32), 'hex'), 1, repeat('x', 81)) $$,
  '23514', null,
  'tags longer than 80 characters are rejected'
);
select throws_ok(
  $$ insert into public.lecture_questions (lecture_id, learner_key, at_sec)
     values ('11111111-1111-4111-8111-111111111111', 'session-1', 1) $$,
  '23514', null,
  'a learner key that is not an HMAC-SHA256 hex digest is rejected'
);
select ok(
  has_table_privilege('authenticated', 'public.lecture_questions', 'select'),
  'signed-in users are granted select explicitly; row-level security limits the rows'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}';
select is(
  (select count(*)::int from public.lecture_questions),
  2,
  'the lecture owner pulls its questions'
);
select is(
  (select question_tag from public.lecture_questions where not follow_up),
  'Why relaxation can lower a distance',
  'the owner sees the question tags'
);
select throws_ok(
  $$ insert into public.lecture_questions (lecture_id, learner_key, at_sec)
     values ('11111111-1111-4111-8111-111111111111', encode(extensions.gen_random_bytes(32), 'hex'), 1) $$,
  '42501', null,
  'browsers cannot write questions, even as the owner'
);

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}';
select is(
  (select count(*)::int from public.lecture_questions),
  0,
  'another professor sees none of them'
);

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated"}';
select is(
  (select count(*)::int from public.lecture_questions),
  0,
  'a student sees none of them'
);

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}';
select is(
  (select count(*)::int from public.lecture_questions),
  2,
  'an admin pulls any lecture''s questions'
);

reset role;
set local role anon;
select throws_ok(
  $$ select count(*) from public.lecture_questions $$,
  '42501', null,
  'signed-out visitors cannot read questions'
);

reset role;
delete from public.lectures where id = '11111111-1111-4111-8111-111111111111';
select is(
  (select count(*)::int from public.lecture_questions),
  0,
  'deleting a lecture deletes its questions'
);

select * from finish();
rollback;
