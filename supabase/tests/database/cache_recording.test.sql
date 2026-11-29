-- Run with `supabase test db` against a local stack. Uses synthetic accounts only.
-- Covers the answer cache (contract K8) and question categories.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000b1', 'owner@example.test'),
  ('00000000-0000-4000-8000-0000000000c1', 'student@example.test');
update public.profiles set role = 'professor' where email = 'owner@example.test';
update public.profiles set role = 'student' where email = 'student@example.test';

insert into public.lectures (id, owner, title, video_type, video_bytes, published_at) values
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-0000000000b1',
   'Shortest paths', 'video/mp4', 1000, now());

-- The backend works as the service role.
set local role service_role;

select lives_ok(
  $$ insert into public.answer_cache (lecture_id, scope, content_version, question_key, question_tag, answer, citations)
     values ('11111111-1111-4111-8111-111111111111', 'win:1590', 1, 'why does this relax',
             'Why relaxation can lower a distance', 'Relaxing an edge checks for a shorter path.',
             '[{"tag":"T1","atSec":1603,"label":"26:43"}]') $$,
  'the backend stores an answer'
);
select throws_ok(
  $$ insert into public.answer_cache (lecture_id, scope, content_version, question_key, answer)
     values ('11111111-1111-4111-8111-111111111111', 'win:1590', 1, 'why does this relax', 'Again.') $$,
  '23505', null,
  'one answer per question in a scope and version'
);
select throws_ok(
  $$ insert into public.answer_cache (lecture_id, scope, content_version, question_key, answer)
     values ('11111111-1111-4111-8111-111111111111', 'win:1590', 1, 'long', repeat('x', 4001)) $$,
  '23514', null,
  'answers longer than 4000 characters are rejected'
);

select is(
  (select answer from public.find_answer('11111111-1111-4111-8111-111111111111', 'win:1590', 1, 'why does this relax')),
  'Relaxing an edge checks for a shorter path.',
  'an identical question finds the answer'
);
select is(
  (select citations->0->>'label' from public.find_answer('11111111-1111-4111-8111-111111111111', 'win:1590', 1, 'why does it relax')),
  '26:43',
  'a similar question finds the answer with its citations'
);
select is(
  (select hits from public.answer_cache),
  2,
  'each hit is counted'
);
select is_empty(
  $$ select * from public.find_answer('11111111-1111-4111-8111-111111111111', 'win:1590', 1, 'what is a priority queue') $$,
  'an unrelated question misses'
);
select is_empty(
  $$ select * from public.find_answer('11111111-1111-4111-8111-111111111111', 'win:1620', 1, 'why does this relax') $$,
  'another moment of the lecture misses'
);
select is_empty(
  $$ select * from public.find_answer('11111111-1111-4111-8111-111111111111', 'win:1590', 2, 'why does this relax') $$,
  'a newer content version misses'
);
select is(
  (select hits from public.answer_cache),
  2,
  'misses are not counted'
);

select lives_ok(
  $$ insert into public.lecture_questions (lecture_id, learner_key, at_sec, topic, question_tag, category)
     values ('11111111-1111-4111-8111-111111111111', encode(extensions.gen_random_bytes(32), 'hex'), 1603,
             'Dijkstra relaxation', 'Why relaxation can lower a distance', 'why') $$,
  'the backend records a question with its category'
);
select throws_ok(
  $$ insert into public.lecture_questions (lecture_id, learner_key, at_sec, category)
     values ('11111111-1111-4111-8111-111111111111', encode(extensions.gen_random_bytes(32), 'hex'), 1, 'gossip') $$,
  '23514', null,
  'an unknown category is rejected'
);
select lives_ok(
  $$ insert into public.lecture_watch_spans (lecture_id, learner_key, start_sec, end_sec)
     values ('11111111-1111-4111-8111-111111111111', encode(extensions.gen_random_bytes(32), 'hex'), 0, 600) $$,
  'the backend records a watch span'
);

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}';
select throws_ok(
  $$ select count(*) from public.answer_cache $$,
  '42501', null,
  'browsers cannot read the cache, even as the lecture owner'
);
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated"}';
select throws_ok(
  $$ select * from public.find_answer('11111111-1111-4111-8111-111111111111', 'win:1590', 1, 'why does this relax') $$,
  '42501', null,
  'browsers cannot call find_answer'
);

reset role;
delete from public.lectures where id = '11111111-1111-4111-8111-111111111111';
select is(
  (select count(*)::int from public.answer_cache),
  0,
  'deleting a lecture deletes its cached answers'
);

select * from finish();
rollback;
