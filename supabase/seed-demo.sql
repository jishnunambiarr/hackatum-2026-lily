-- Demo data for the professor insights dashboard (epic #31, task 1.2).
--
-- Everything here is synthetic: 30 made-up students ("demo student 1..30")
-- whose learner keys are hashes of those labels, not of real accounts. No
-- account, question text or answer is stored, the same as real recording.
--
-- Run it as the database owner (local `psql`, or the Supabase SQL editor). It
-- needs 20261129145000_cache_recording.sql. Choose where the data goes:
--
--   lily.demo_owner    email of the professor who owns the demo lecture.
--                      Default: the earliest professor or admin.
--   lily.demo_lecture  id of an existing lecture to fill instead of creating
--                      "Demo · Shortest paths". Use one of yours with a real
--                      video so the timeline previews frames.
--
--   psql "$DB_URL" -v ON_ERROR_STOP=1 \
--     -c "set lily.demo_owner = 'you@example.com'" -f supabase/seed-demo.sql
--
-- In the SQL editor, put `set lily.demo_owner = '…';` above the script.
--
-- Running it again replaces the demo rows and leaves real rows alone. To remove
-- the demo lecture, delete it from Professor uploads; its rows go with it.
--
-- The story the dashboard should tell, on a 45-minute lecture:
--   12:50  edge relaxation: the biggest hotspot, many follow-ups, and fewer
--          questions after a change logged 10 days ago
--   27:20  negative edges: a second hotspot, then the biggest drop in viewers
--   36:50  priority queue: definitions and notation, for those who stayed
--   05:00  graph representation: a small but visible moment
--   02:00, 20:00  only two learners each, so the dashboard hides them

begin;

create temporary table demo_target on commit drop as
with chosen_owner as (
  select p.id
  from public.profiles p
  where p.role in ('professor', 'admin')
    and (nullif(current_setting('lily.demo_owner', true), '') is null
      or p.email = lower(btrim(current_setting('lily.demo_owner', true))))
  order by p.created_at
  limit 1
)
select
  coalesce(nullif(current_setting('lily.demo_lecture', true), '')::uuid,
           'd3e00000-0000-4000-8000-000000000001'::uuid) as lecture_id,
  nullif(current_setting('lily.demo_lecture', true), '') is null as create_lecture,
  (select id from chosen_owner) as owner;

do $$
declare
  target demo_target;
begin
  select * into target from demo_target;
  if target.create_lecture and target.owner is null then
    raise exception 'No professor found for the demo lecture. Sign up as a professor first, or set lily.demo_owner to a professor''s email.';
  end if;
  if not target.create_lecture
      and not exists (select 1 from public.lectures where id = target.lecture_id) then
    raise exception 'Lecture % does not exist.', target.lecture_id;
  end if;
end
$$;

-- The demo lecture has no video file: the dashboard works without one, and a
-- real lecture can be chosen with lily.demo_lecture to get frame previews.
insert into public.lectures (id, owner, title, video_type, video_bytes, published_at)
select lecture_id, owner, 'Demo · Shortest paths', 'video/mp4', 1, now() - interval '21 days'
from demo_target
where create_lecture
on conflict (id) do nothing;

-- The 30 synthetic students and how far each one watched.
create temporary table demo_students on commit drop as
select
  n,
  encode(extensions.digest('lily-demo-student-' || n || ':' || t.lecture_id, 'sha256'), 'hex') as learner_key,
  case
    when n <= 4 then 600 + n * 90           -- left early, before 20:00
    when n <= 16 then 1660 + (n * 37) % 140 -- left right after negative edges
    else 2700                               -- watched to the end
  end::numeric(7, 1) as end_sec
from generate_series(1, 30) as n, demo_target t;

delete from public.lecture_questions
where lecture_id = (select lecture_id from demo_target)
  and learner_key in (select learner_key from demo_students);
delete from public.lecture_watch_spans
where lecture_id = (select lecture_id from demo_target)
  and learner_key in (select learner_key from demo_students);
delete from public.lecture_changes
where lecture_id = (select lecture_id from demo_target)
  and note like 'Demo: %';

-- One span from the start to where each student stopped, and a rewatch of the
-- relaxation example for every fifth student.
insert into public.lecture_watch_spans (lecture_id, learner_key, start_sec, end_sec, created_at)
select t.lecture_id, s.learner_key, 0, s.end_sec, now() - ((s.n % 20) || ' days')::interval
from demo_students s, demo_target t
union all
select t.lecture_id, s.learner_key, 700, 860, now() - ((s.n % 20) || ' days')::interval + interval '1 hour'
from demo_students s, demo_target t
where s.n % 5 = 0;

-- Each moment: which students ask (first_student, then the next ones in turn),
-- around which second, and how many ask again about the same frame.
create temporary table demo_moments on commit drop as
select * from (values
  -- center, spread, topic, question_tag, category, askers, first_student, follow_ups, days_ago_from
  (770,  40, 'Edge relaxation',      'Why relaxing an edge can lower a distance',    'why',          10,  1, 5, 10),
  (790,  30, 'Edge relaxation',      'How to relax an edge step by step',            'how_to',        4,  9, 0, 10),
  (1640, 50, 'Negative edge weights', 'Why Dijkstra fails with negative edges',      'why',           8,  5, 2, 0),
  (1660, 40, 'Negative edge weights', 'An example where a negative edge breaks it',  'example',       4, 12, 0, 0),
  (2210, 30, 'Priority queue',        'What decrease-key means',                     'definition',    5, 17, 1, 0),
  (2240, 30, 'Priority queue',        'How to read the d[v] notation',               'notation',      3, 22, 0, 0),
  (300,  20, 'Graph representation',  'How an adjacency list stores edge weights',   'explanation',   3, 25, 0, 0),
  (120,  10, 'Big-O notation',        'What O(log n) means here',                    'prerequisite',  2, 28, 0, 0),
  (1200, 15, 'Shortest path trees',   'Why the predecessors form a tree',            'explanation',   2,  3, 0, 0)
) as m (center, spread, topic, question_tag, category, askers, first_student, follow_ups, days_ago_from);

-- Askers wrap around inside the students who were still watching at that moment.
create temporary table demo_asks on commit drop as
select
  m.*,
  i,
  w.learner_key,
  greatest(0, m.center - m.spread + (i * 37) % (2 * m.spread + 1)) as at_sec,
  -- Relaxation questions mostly come from before the logged change.
  now() - (((m.days_ago_from + (i * 3) % (20 - m.days_ago_from)) || ' days')::interval)
        - ((i * 5 % 24) || ' hours')::interval as created_at
from demo_moments m
cross join generate_series(1, m.askers) as i
cross join lateral (
  select learner_key
  from (select s.learner_key, row_number() over (order by s.n) - 1 as pos, count(*) over () as total
        from demo_students s
        where s.end_sec > m.center + m.spread
          and s.n >= m.first_student) watching
  where pos = (i - 1) % total
) as w;

insert into public.lecture_questions
  (lecture_id, learner_key, at_sec, topic, question_tag, category, follow_up, created_at)
select t.lecture_id, a.learner_key, a.at_sec, a.topic, a.question_tag, a.category, false, a.created_at
from demo_asks a, demo_target t
union all
select t.lecture_id, a.learner_key, a.at_sec, a.topic, 'Asked again about the same step', a.category, true,
       a.created_at + interval '2 minutes'
from demo_asks a, demo_target t
where a.i <= a.follow_ups;

-- A few questions about the relaxation example after it was re-recorded.
insert into public.lecture_questions
  (lecture_id, learner_key, at_sec, topic, question_tag, category, follow_up, created_at)
select t.lecture_id, s.learner_key, 760 + s.n, 'Edge relaxation',
       'Why relaxing an edge can lower a distance', 'why', false,
       now() - ((s.n % 5) || ' days')::interval
from demo_students s, demo_target t
where s.n in (20, 24, 27);

insert into public.lecture_changes (lecture_id, changed_at, at_sec, note)
select lecture_id, now() - interval '10 days', 770, 'Demo: re-recorded the relaxation example'
from demo_target;

select
  (select lecture_id from demo_target) as lecture_id,
  (select count(*) from public.lecture_questions q, demo_target t
    where q.lecture_id = t.lecture_id and q.learner_key in (select learner_key from demo_students)) as demo_questions,
  (select count(*) from public.lecture_watch_spans w, demo_target t
    where w.lecture_id = t.lecture_id and w.learner_key in (select learner_key from demo_students)) as demo_watch_spans;

commit;
