-- Question insights: one row per explained question a learner chose to share.
-- Stores no name, question text or video frame. See docs/specs/question-insights.md.
create table if not exists public.lecture_questions (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  -- Library lecture id (worker/library.mjs), not a foreign key while media lives on the studio computer.
  lecture_id uuid not null,
  -- Random per lecture opening in the browser; never linked to an account.
  session_id uuid not null,
  -- Playback position of the paused frame, in seconds.
  at_sec numeric(7, 1) not null check (at_sec >= 0 and at_sec <= 86400),
  -- Concept label chosen by the model, null when it gave none.
  topic text check (char_length(topic) between 1 and 60),
  -- Neutral model summary of what the learner wanted to know, never the learner's own wording.
  question_tag text check (char_length(question_tag) between 1 and 80),
  -- True for a further question on the same paused frame.
  follow_up boolean not null default false
);

-- Upgrade a table created by an earlier draft of this migration, which had no question_tag.
alter table public.lecture_questions
  add column if not exists question_tag text
    check (char_length(question_tag) between 1 and 80);

create index if not exists lecture_questions_lecture_id_idx
  on public.lecture_questions (lecture_id, id);

-- Only the studio server's secret key (which bypasses RLS) may read or write.
-- No policies are defined, so the publishable/anon key gets nothing.
alter table public.lecture_questions enable row level security;
revoke all on public.lecture_questions from anon, authenticated;
