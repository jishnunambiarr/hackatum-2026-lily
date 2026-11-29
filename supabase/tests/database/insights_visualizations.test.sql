-- Run with `supabase test db` against a local stack. Uses synthetic accounts only.
-- Covers who can read watch spans and read, log and delete lecture changes.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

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
insert into public.lecture_watch_spans (lecture_id, learner_key, start_sec, end_sec) values
  ('11111111-1111-4111-8111-111111111111', encode(extensions.gen_random_bytes(32), 'hex'), 0, 600),
  ('11111111-1111-4111-8111-111111111111', encode(extensions.gen_random_bytes(32), 'hex'), 0, 1200);

select throws_ok(
  $$ insert into public.lecture_watch_spans (lecture_id, learner_key, start_sec, end_sec)
     values ('11111111-1111-4111-8111-111111111111', encode(extensions.gen_random_bytes(32), 'hex'), 50, 40) $$,
  '23514', null,
  'a span that ends before it starts is rejected'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}';
select is(
  (select count(*)::int from public.lecture_watch_spans),
  2,
  'the lecture owner reads its watch spans'
);
select throws_ok(
  $$ insert into public.lecture_watch_spans (lecture_id, learner_key, start_sec, end_sec)
     values ('11111111-1111-4111-8111-111111111111', encode(extensions.gen_random_bytes(32), 'hex'), 0, 10) $$,
  '42501', null,
  'browsers cannot write watch spans, even as the owner'
);
select lives_ok(
  $$ insert into public.lecture_changes (lecture_id, at_sec, note)
     values ('11111111-1111-4111-8111-111111111111', 770, 'Re-recorded the relaxation example') $$,
  'the owner logs a change'
);
select throws_ok(
  $$ insert into public.lecture_changes (lecture_id, note)
     values ('11111111-1111-4111-8111-111111111111', repeat('x', 121)) $$,
  '23514', null,
  'change notes longer than 120 characters are rejected'
);
select throws_ok(
  $$ update public.lecture_changes set note = 'edited' $$,
  '42501', null,
  'changes cannot be edited, only deleted and logged again'
);

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}';
select is(
  (select count(*)::int from public.lecture_watch_spans),
  0,
  'another professor sees no watch spans'
);
select is(
  (select count(*)::int from public.lecture_changes),
  0,
  'another professor sees no changes'
);
select throws_ok(
  $$ insert into public.lecture_changes (lecture_id, note)
     values ('11111111-1111-4111-8111-111111111111', 'Not my lecture') $$,
  '42501', null,
  'another professor cannot log a change on the lecture'
);
delete from public.lecture_changes;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}';
select is(
  (select count(*)::int from public.lecture_changes),
  1,
  'another professor cannot delete the owner''s changes'
);

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated"}';
select is(
  (select count(*)::int from public.lecture_watch_spans) +
  (select count(*)::int from public.lecture_changes),
  0,
  'a student sees no spans or changes'
);

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}';
select is(
  (select count(*)::int from public.lecture_changes),
  1,
  'an admin reads any lecture''s changes'
);

reset role;
set local role anon;
select throws_ok(
  $$ select count(*) from public.lecture_changes $$,
  '42501', null,
  'signed-out visitors cannot read changes'
);

reset role;
delete from public.lectures where id = '11111111-1111-4111-8111-111111111111';
select is(
  (select count(*)::int from public.lecture_watch_spans) +
  (select count(*)::int from public.lecture_changes),
  0,
  'deleting a lecture deletes its spans and changes'
);

select * from finish();
rollback;
