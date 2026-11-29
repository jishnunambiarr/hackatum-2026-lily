-- Run with `supabase test db` against a local stack. Uses synthetic accounts only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(40);

insert into public.admin_emails (email) values ('admin@example.test');
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'admin@example.test'),
  ('00000000-0000-4000-8000-00000000000b', 'prof@example.test'),
  ('00000000-0000-4000-8000-00000000000c', 'student@example.test'),
  ('00000000-0000-4000-8000-00000000000d', 'late-admin@example.test');

-- Roles and onboarding -------------------------------------------------------

select is(
  (select role from public.profiles where email = 'admin@example.test'),
  'admin'::public.app_role,
  'an allowlisted email becomes admin at sign-up'
);
select is(
  (select role from public.profiles where email = 'student@example.test'),
  null,
  'other accounts start without a role'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}';
select throws_ok(
  $$ select public.choose_role('admin') $$,
  'P0001', 'Choose student or professor.',
  'onboarding cannot pick admin'
);
select is(public.choose_role('student'), 'student'::public.app_role, 'onboarding sets student');
select throws_ok(
  $$ select public.choose_role('professor') $$,
  'P0001', 'Your role is already set. Ask an admin to change it.',
  'a role can be chosen only once'
);
select throws_ok(
  $$ update public.profiles set role = 'admin' where id = auth.uid() $$,
  '42501', null,
  'users cannot edit profiles directly'
);
select is(
  (select count(*)::int from public.profiles),
  1,
  'a student sees only their own profile'
);
select throws_ok(
  $$ select public.set_user_role('00000000-0000-4000-8000-00000000000b', 'admin') $$,
  'P0001', 'Only admins can change roles.',
  'a student cannot change roles'
);

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select is(public.choose_role('professor'), 'professor'::public.app_role, 'onboarding sets professor');

reset role;
set local role anon;
select throws_ok(
  $$ select public.choose_role('student') $$,
  '42501', null,
  'anonymous visitors cannot call onboarding'
);
reset role;

-- Lecture reservations --------------------------------------------------------

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}';
select throws_ok(
  $$ insert into public.lectures (title, video_type, video_bytes)
     values ('Student upload', 'video/mp4', 1000) $$,
  '42501', null,
  'students cannot reserve lectures'
);

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select throws_ok(
  $$ insert into public.lectures (title, video_type, video_bytes)
     values ('Too big', 'video/mp4', 62914560) $$,
  '23514', null,
  'a 60 MiB video is refused'
);
select throws_ok(
  $$ insert into public.lectures (title, video_type, video_bytes)
     values ('QuickTime', 'video/quicktime', 1000) $$,
  '23514', null,
  'a format the player cannot use is refused'
);
select throws_ok(
  $$ insert into public.lectures (title, video_type, video_bytes, transcript_bytes)
     values ('Long captions', 'video/webm', 1000, 2097152) $$,
  '23514', null,
  'a transcript over 1 MiB is refused'
);
select throws_ok(
  $$ insert into public.lectures (title, video_type, video_bytes, published_at)
     values ('Skip checks', 'video/webm', 1000, now()) $$,
  '42501', null,
  'a lecture cannot be inserted already published'
);
select lives_ok(
  $$ insert into public.lectures (id, title, video_type, video_bytes, transcript_bytes)
     values ('00000000-0000-4000-8000-0000000000f1', 'Week 1', 'video/mp4', 41943040, 2048) $$,
  'a professor reserves a 40 MiB lecture with a transcript'
);
select is(
  (select video_path || ' ' || transcript_path from public.lectures
   where id = '00000000-0000-4000-8000-0000000000f1'),
  '00000000-0000-4000-8000-0000000000f1/video.mp4 00000000-0000-4000-8000-0000000000f1/captions.vtt',
  'file paths derive from the lecture id and format'
);

-- Storage and publishing --------------------------------------------------------

select throws_ok(
  $$ select public.publish_lecture('00000000-0000-4000-8000-0000000000f1') $$,
  'P0001', 'The uploaded video does not match the declared file. Upload it again.',
  'publishing needs the uploaded video'
);

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}';
select is(
  (select count(*)::int from public.lectures),
  0,
  'students do not see drafts'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, metadata)
     values ('lectures', '00000000-0000-4000-8000-0000000000f1/video.mp4',
             '{"size": 41943040, "mimetype": "video/mp4"}') $$,
  '42501', null,
  'students cannot upload lecture files'
);

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, metadata)
     values ('lectures', '00000000-0000-4000-8000-0000000000f1/other.mp4',
             '{"size": 10, "mimetype": "video/mp4"}') $$,
  '42501', null,
  'professors cannot upload to undeclared paths'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name, metadata)
     values ('lectures', '00000000-0000-4000-8000-0000000000f1/video.mp4',
             '{"size": 41943040, "mimetype": "video/mp4"}') $$,
  'a professor uploads the declared video'
);
select throws_ok(
  $$ select public.publish_lecture('00000000-0000-4000-8000-0000000000f1') $$,
  'P0001', 'The uploaded transcript does not match the declared file. Upload it again.',
  'publishing needs the declared transcript'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name, metadata)
     values ('lecture-captions', '00000000-0000-4000-8000-0000000000f1/captions.vtt',
             '{"size": 2048, "mimetype": "text/vtt"}') $$,
  'a professor uploads the declared transcript'
);
select isnt(
  (public.publish_lecture('00000000-0000-4000-8000-0000000000f1')).published_at,
  null,
  'a complete draft publishes'
);

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}';
select is(
  (select count(*)::int from storage.objects
   where bucket_id in ('lectures', 'lecture-captions')
     and name like '00000000-0000-4000-8000-0000000000f1/%'),
  2,
  'students read published lecture files'
);
delete from public.lectures where id = '00000000-0000-4000-8000-0000000000f1';
select is(
  (select count(*)::int from public.lectures),
  1,
  'students cannot delete lectures'
);

-- Drafts, stored bytes and demotion --------------------------------------------

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select lives_ok(
  $$ insert into public.lectures (id, title, video_type, video_bytes)
     values ('00000000-0000-4000-8000-0000000000f2', 'Small draft', 'video/webm', 1000) $$,
  'a professor opens a draft'
);
select throws_ok(
  $$ insert into public.lectures (title, video_type, video_bytes)
     values ('Second draft', 'video/webm', 1000) $$,
  'P0001', 'Finish or delete your incomplete upload first.',
  'a professor has at most one open draft'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name, metadata)
     values ('lectures', '00000000-0000-4000-8000-0000000000f2/video.webm',
             '{"size": 52428800, "mimetype": "video/webm"}') $$,
  'Storage holds more than the draft declared'
);
reset role;
select is(
  public.lecture_storage_used(),
  41943040::bigint + 2048 + 52428800,
  'an open draft reserves the full 50 MiB video cap, not its smaller declared size'
);
set local role authenticated;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select lives_ok(
  $$ select public.set_user_role('00000000-0000-4000-8000-00000000000b', 'student') $$,
  'an admin demotes the professor'
);
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select throws_ok(
  $$ select public.publish_lecture('00000000-0000-4000-8000-0000000000f2') $$,
  'P0001', 'Only professors and admins can publish lectures.',
  'a demoted owner cannot publish a draft'
);
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select lives_ok(
  $$ select public.set_user_role('00000000-0000-4000-8000-00000000000b', 'professor') $$,
  'an admin restores the professor'
);

-- Storage budget ------------------------------------------------------------------

reset role;
update public.lectures set published_at = now() where id = '00000000-0000-4000-8000-0000000000f2';
-- 90 MiB counted so far. 16 published 50 MiB lectures reach 890 MiB.
insert into public.lectures (owner, title, video_type, video_bytes, published_at)
select '00000000-0000-4000-8000-00000000000b', 'Filler ' || n, 'video/webm', 52428800, now()
from generate_series(1, 16) n;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}';
select throws_ok(
  $$ insert into public.lectures (title, video_type, video_bytes)
     values ('One too many', 'video/mp4', 31457280) $$,
  'P0001', 'The lecture library is full. Each upload needs 50 MB free while it uploads. Delete a lecture to make room.',
  'a draft whose 50 MiB reservation would pass the 900 MiB budget is refused'
);
reset role;
select is(
  public.lecture_storage_used(),
  943718400::bigint - 10485760 + 2048,
  'a refused reservation leaves usage unchanged'
);
select is(
  (select count(*)::int from public.lectures where title = 'One too many'),
  0,
  'a refused reservation stores no draft'
);
set local role authenticated;

-- Admins ----------------------------------------------------------------------------

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select is(
  (public.set_user_role('00000000-0000-4000-8000-00000000000c', 'professor')).role,
  'professor'::public.app_role,
  'an admin changes another user''s role'
);
select throws_ok(
  $$ select public.set_user_role('00000000-0000-4000-8000-00000000000a', 'student') $$,
  'P0001', 'Admins cannot change their own role.',
  'an admin cannot demote themselves'
);

reset role;
insert into public.admin_emails (email) values ('late-admin@example.test');
select is(
  (select role from public.profiles where email = 'late-admin@example.test'),
  'admin'::public.app_role,
  'allowlisting an existing account promotes it'
);

select * from finish();
rollback;
