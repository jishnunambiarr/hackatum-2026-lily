-- Data for the richer question insights views: which parts of a lecture each
-- learner watched (to turn raw question counts into rates), and the
-- changes a professor made to a lecture (to compare questions before and after).

-- One row per continuous stretch of playback by one learner. Written by
-- the tutoring backend with the service role, like lecture_questions.
create table public.lecture_watch_spans (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  lecture_id uuid not null references public.lectures (id) on delete cascade,
  -- The same learner_key as lecture_questions, so viewers and askers count alike.
  learner_key text not null check (learner_key ~ '^[0-9a-f]{64}$'),
  start_sec numeric(7, 1) not null check (start_sec >= 0 and start_sec <= 86400),
  end_sec numeric(7, 1) not null check (end_sec <= 86400),
  check (end_sec > start_sec)
);

create index lecture_watch_spans_lecture_id_idx
  on public.lecture_watch_spans (lecture_id, id);

alter table public.lecture_watch_spans enable row level security;

create policy "Lecture owners and admins read their lectures' watch spans"
  on public.lecture_watch_spans for select to authenticated
  using (
    (select public.current_app_role()) = 'admin'
    or exists (
      select 1 from public.lectures l
      where l.id = lecture_id and l.owner = (select auth.uid())
    )
  );

revoke all on public.lecture_watch_spans from anon;
revoke insert, update, delete, truncate on public.lecture_watch_spans from authenticated;
grant select on public.lecture_watch_spans to authenticated;

-- A change the professor made, such as re-recording a segment or posting a
-- clarification. at_sec optionally pins it to a moment in the video.
create table public.lecture_changes (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  lecture_id uuid not null references public.lectures (id) on delete cascade,
  changed_at timestamptz not null default now(),
  at_sec numeric(7, 1) check (at_sec >= 0 and at_sec <= 86400),
  note text not null check (char_length(note) between 1 and 120)
);

create index lecture_changes_lecture_id_idx
  on public.lecture_changes (lecture_id, changed_at);

alter table public.lecture_changes enable row level security;

create policy "Lecture owners and admins read their lectures' changes"
  on public.lecture_changes for select to authenticated
  using (
    (select public.current_app_role()) = 'admin'
    or exists (
      select 1 from public.lectures l
      where l.id = lecture_id and l.owner = (select auth.uid())
    )
  );

create policy "Lecture owners and admins log changes"
  on public.lecture_changes for insert to authenticated
  with check (
    (select public.current_app_role()) = 'admin'
    or exists (
      select 1 from public.lectures l
      where l.id = lecture_id and l.owner = (select auth.uid())
    )
  );

create policy "Lecture owners and admins delete changes"
  on public.lecture_changes for delete to authenticated
  using (
    (select public.current_app_role()) = 'admin'
    or exists (
      select 1 from public.lectures l
      where l.id = lecture_id and l.owner = (select auth.uid())
    )
  );

revoke all on public.lecture_changes from anon;
-- No update: a wrong entry is deleted and logged again.
revoke update, truncate on public.lecture_changes from authenticated;
grant select, insert, delete on public.lecture_changes to authenticated;
