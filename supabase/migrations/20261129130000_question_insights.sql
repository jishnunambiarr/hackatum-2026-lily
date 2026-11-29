-- Question insights: the table the professor dashboard reads.
-- Spec: docs/specs/question-insights.md. Builds on 20261129120000_roles_and_lecture_library.sql.
--
-- Contract for whoever records questions (see issue #11): insert one row per
-- explained question a learner chose to share, with the service role. Store no
-- account, question text, frame or answer.

create table public.lecture_questions (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  -- Unknown lectures are rejected; deleting a lecture deletes its questions.
  lecture_id uuid not null references public.lectures (id) on delete cascade,
  -- Stable pseudonym for one learner in this lecture, so the 3-learner threshold
  -- counts people, not lecture openings. The backend derives it as
  -- hex(HMAC-SHA256(server secret, user_id || ':' || lecture_id)): it never
  -- reaches the browser that asks and cannot be linked across lectures.
  learner_key text not null check (learner_key ~ '^[0-9a-f]{64}$'),
  -- Playback position of the paused frame, in seconds.
  at_sec numeric(7, 1) not null check (at_sec >= 0 and at_sec <= 86400),
  -- LLM concept label, e.g. "Dijkstra relaxation"; null when none was given.
  topic text check (char_length(topic) between 1 and 60),
  -- LLM summary of what was asked, e.g. "Why relaxation can lower a distance".
  -- Never the learner's own wording.
  question_tag text check (char_length(question_tag) between 1 and 80),
  -- True for a further question on the same paused frame.
  follow_up boolean not null default false
);

create index lecture_questions_lecture_id_idx
  on public.lecture_questions (lecture_id, id);

alter table public.lecture_questions enable row level security;

-- The dashboard pulls the rows of a lecture its viewer owns, or any lecture for an admin.
-- No insert, update or delete policies: only the service role writes.
create policy "Lecture owners and admins read their lectures' questions"
  on public.lecture_questions for select to authenticated
  using (
    (select public.current_app_role()) = 'admin'
    or exists (
      select 1 from public.lectures l
      where l.id = lecture_id and l.owner = (select auth.uid())
    )
  );

revoke all on public.lecture_questions from anon;
revoke insert, update, delete, truncate on public.lecture_questions from authenticated;
-- Grant reads explicitly instead of relying on Supabase's automatic API grants.
grant select on public.lecture_questions to authenticated;
