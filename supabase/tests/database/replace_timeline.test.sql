-- Run with `supabase test db`. A failed replacement must keep the previous timeline.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000b9', 'timeline-prof@example.test'),
  ('00000000-0000-4000-8000-0000000000c9', 'timeline-other@example.test');
update public.profiles set role = 'professor'
  where id in ('00000000-0000-4000-8000-0000000000b9', '00000000-0000-4000-8000-0000000000c9');
insert into public.lectures (id, owner, title, video_type, video_bytes, published_at) values
  ('11111111-1111-4111-8111-1111111111b9', '00000000-0000-4000-8000-0000000000b9',
   'Timeline', 'video/mp4', 1000, now());
insert into public.lecture_segments (lecture_id, seq, start_sec, end_sec, title) values
  ('11111111-1111-4111-8111-1111111111b9', 0, 0, 60, 'Original');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000b9","role":"authenticated"}';

select throws_ok(
  $$ select public.replace_lecture_segments('11111111-1111-4111-8111-1111111111b9',
       '[{"seq":0,"start_sec":10,"end_sec":5}]') $$,
  '23514', null,
  'an invalid replacement is refused'
);
select is(
  (select title from public.lecture_segments where lecture_id = '11111111-1111-4111-8111-1111111111b9'),
  'Original',
  'the previous chapters survive a failed replacement'
);
select lives_ok(
  $$ select public.replace_lecture_segments('11111111-1111-4111-8111-1111111111b9',
       '[{"seq":0,"start_sec":0,"end_sec":30,"title":"New"},{"seq":1,"start_sec":30,"end_sec":60,"title":"Next"}]') $$,
  'the owner replaces the chapters'
);
select is(
  (select count(*)::int from public.lecture_segments where lecture_id = '11111111-1111-4111-8111-1111111111b9'),
  2,
  'the new chapters replace the old ones'
);

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000c9","role":"authenticated"}';
select throws_ok(
  $$ select public.replace_lecture_cues('11111111-1111-4111-8111-1111111111b9', '[]') $$,
  'P0001', null,
  'another professor cannot replace the transcript'
);

select * from finish();
rollback;
