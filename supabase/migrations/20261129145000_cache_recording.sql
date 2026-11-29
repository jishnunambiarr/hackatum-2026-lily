-- Answer cache (contract K8) and what recording needs for the insights dashboard.
-- Epic #31, task 1. Builds on 20261129130000_question_insights.sql and
-- 20261129140000_insights_visualizations.sql.
--
-- Only the tutoring backend touches the cache, with the service role: it looks
-- an answer up with find_answer before teaching and stores the new answer
-- after. Browsers never read or write it.

create extension if not exists pg_trgm with schema extensions;

create table public.answer_cache (
  id bigint generated always as identity primary key,
  lecture_id uuid not null references public.lectures (id) on delete cascade,
  -- Where in the lecture the question was asked: 'seg:7' once the context
  -- builder exists, until then 'win:<atSec rounded down to 30>'.
  scope text not null check (char_length(scope) between 1 and 40),
  -- Bumped when a lecture's content changes, so stale answers stop matching.
  content_version int not null,
  -- The question lowercased, punctuation removed and whitespace collapsed.
  question_key text not null check (char_length(question_key) between 1 and 300),
  question_tag text check (char_length(question_tag) <= 80),
  -- The step narrations joined.
  answer text not null check (char_length(answer) <= 4000),
  citations jsonb not null default '[]',
  hits int not null default 0,
  unique (lecture_id, scope, content_version, question_key)
);

alter table public.answer_cache enable row level security;
revoke all on public.answer_cache from anon, authenticated;
grant select, insert, update on public.answer_cache to service_role;

-- Returns the closest cached answer in the same lecture, scope and version, and
-- counts the hit. Returns no row when nothing is similar enough.
create function public.find_answer(l uuid, s text, v int, q text)
returns setof public.answer_cache language sql security definer set search_path = '' as $$
  update public.answer_cache set hits = hits + 1 where id = (
    select id from public.answer_cache
    where lecture_id = l and scope = s and content_version = v
      and extensions.similarity(question_key, q) >= 0.6
    order by extensions.similarity(question_key, q) desc limit 1)
  returning *
$$;
revoke execute on function public.find_answer(uuid, text, int, text) from public, anon, authenticated;
grant execute on function public.find_answer(uuid, text, int, text) to service_role;

-- What kind of help was asked for, from the same small model call as the topic.
-- Null for rows recorded before categories existed.
alter table public.lecture_questions add column category text
  check (category in ('explanation','why','how_to','example','definition','prerequisite','notation','other'));

-- The backend records questions and watch spans with the service role.
grant select, insert on public.lecture_questions, public.lecture_watch_spans to service_role;
