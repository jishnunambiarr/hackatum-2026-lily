# Data contracts

Frozen for this implementation round. Build against these shapes and fixtures; you do not need another track's code. Change a contract only by telling the owner of both sides.

| Id | Boundary | Producer → consumer | Owner |
| --- | --- | --- | --- |
| K1 | Stage (surface) | Pages → tutor | A |
| K2 | `teach` request and response | Tutor → gateway | B |
| K3 | Model metadata and question recording | Gateway → database | B |
| K4 | Assignment tables and functions | Database → web | C |
| K5 | Web components | A ↔ C ↔ D | A |
| **K6** | **Lecture timeline and materials** | Upload → database | A |
| **K7** | **Context packet and citations** | Gateway → model → web | B |
| **K8** | **Answer cache** | Gateway ↔ database | C |

**K1, K2, K6, K7 and K8 are very high priority. K4 and the assignment parts of K3 and K5 are low priority.** Design: [ingestion](ingestion.md).

Open PR #26 also changes `tutor.js` and `teach.mjs` and adds `whiteboard: true` to K2. Merge it before editing those files.

## K6 Lecture timeline and materials

New file `supabase/migrations/20261129150000_ingestion.sql`:

```sql
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200)
);
alter table public.lectures add column course_id uuid references public.courses (id) on delete set null;
alter table public.lectures add column content_version int not null default 1;

create table public.materials (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  lecture_id uuid references public.lectures (id) on delete cascade,
  kind text not null check (kind in ('slides','other')),
  title text not null check (char_length(title) between 1 and 200),
  path text not null unique
);
create table public.lecture_cues (
  lecture_id uuid not null references public.lectures (id) on delete cascade,
  start_sec numeric(7,1) not null,
  end_sec numeric(7,1) not null check (end_sec > start_sec),
  body text not null check (char_length(body) <= 1000),
  primary key (lecture_id, start_sec)
);
create table public.lecture_segments (
  lecture_id uuid not null references public.lectures (id) on delete cascade,
  seq int not null,
  start_sec numeric(7,1) not null,
  end_sec numeric(7,1) not null check (end_sec > start_sec),
  slide_page int,
  slide_text text check (char_length(slide_text) <= 4000),
  image_path text,
  title text check (char_length(title) <= 120),
  summary text check (char_length(summary) <= 600),
  primary key (lecture_id, seq)
);

alter table public.courses enable row level security;
alter table public.materials enable row level security;
alter table public.lecture_cues enable row level security;
alter table public.lecture_segments enable row level security;
revoke all on public.courses, public.materials, public.lecture_cues, public.lecture_segments from anon, authenticated;
grant select, delete on public.courses, public.materials, public.lecture_cues, public.lecture_segments to authenticated;
grant insert on public.courses, public.materials, public.lecture_cues, public.lecture_segments to authenticated;
grant select on public.courses, public.materials, public.lecture_cues, public.lecture_segments to service_role;
grant update (course_id) on public.lectures to authenticated;

create function public.owns_lecture(l uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.lectures where id = l
    and owner = auth.uid() and public.current_app_role() in ('professor','admin'))
$$;
revoke execute on function public.owns_lecture(uuid) from public, anon;
grant execute on function public.owns_lecture(uuid) to authenticated;

create policy "Owners set the course" on public.lectures for update to authenticated
  using (public.owns_lecture(id)) with check (public.owns_lecture(id)
    and (course_id is null or exists (select 1 from public.courses c where c.id = course_id and c.owner = auth.uid())));

create policy "Roles read courses" on public.courses for select to authenticated
  using (public.current_app_role() is not null);
create policy "Professors create courses" on public.courses for insert to authenticated
  with check (owner = auth.uid() and public.current_app_role() in ('professor','admin'));
create policy "Owners delete courses" on public.courses for delete to authenticated using (owner = auth.uid());

create policy "Roles read materials" on public.materials for select to authenticated
  using (public.current_app_role() is not null and (lecture_id is null
    or exists (select 1 from public.lectures l where l.id = lecture_id)));
create policy "Course owners add materials" on public.materials for insert to authenticated
  with check (exists (select 1 from public.courses c where c.id = course_id and c.owner = auth.uid())
    and (lecture_id is null or public.owns_lecture(lecture_id)));
create policy "Course owners delete materials" on public.materials for delete to authenticated
  using (exists (select 1 from public.courses c where c.id = course_id and c.owner = auth.uid()));

-- Readable when the lecture is readable: the subquery applies the lectures policy.
create policy "Read cues" on public.lecture_cues for select to authenticated
  using (exists (select 1 from public.lectures l where l.id = lecture_id));
create policy "Write cues" on public.lecture_cues for insert to authenticated
  with check (public.owns_lecture(lecture_id));
create policy "Delete cues" on public.lecture_cues for delete to authenticated
  using (public.owns_lecture(lecture_id));
create policy "Read segments" on public.lecture_segments for select to authenticated
  using (exists (select 1 from public.lectures l where l.id = lecture_id));
create policy "Write segments" on public.lecture_segments for insert to authenticated
  with check (public.owns_lecture(lecture_id));
create policy "Delete segments" on public.lecture_segments for delete to authenticated
  using (public.owns_lecture(lecture_id));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('materials', 'materials', false, 20971520, array['application/pdf','image/jpeg'])
on conflict (id) do nothing;
create policy "Professors upload materials" on storage.objects for insert to authenticated
  with check (bucket_id = 'materials' and public.current_app_role() in ('professor','admin'));
create policy "Roles read materials files" on storage.objects for select to authenticated
  using (bucket_id = 'materials' and public.current_app_role() is not null);
```

Paths in `materials`: slides `<uuid>.pdf`, segment images `<lectureId>/seg-<seq>.jpg` (≤ 1280 px). Both count against the 1 GB quota. Demo limitation: signed-in users who know a path can read it.

The upload code produces exactly these rows:

```js
export const cues = [{ lecture_id, start_sec: 1603.0, end_sec: 1608.5, body: "so we relax the edge" }];
export const segments = [{ lecture_id, seq: 7, start_sec: 1603, end_sec: 1742, slide_page: 12,
  slide_text: "Relaxation d[v] = min(...)", image_path: lecture_id + "/seg-7.jpg",
  title: "Relaxation step", summary: "Shows how a shorter path replaces the old distance." }];
```

Order of ingestion: cues from the uploaded `.vtt` first (this alone enables recaps), then slides and segments, then summaries. Re-ingesting deletes and reinserts the rows.

## K7 Context packet and citations

Built by `buildContext(db, { lectureId, atSec, question })` in `supabase/functions/_shared/context.mjs`:

```js
{
  window: { from: 1603, to: 1903 },          // never beyond atSec
  segmentSeq: 7,
  outline: ["Graphs", "Shortest paths", "Relaxation step"],
  sources: [
    { tag: "T1", atSec: 1603, text: "so we relax the edge" },
    { tag: "S12", page: 12, text: "Relaxation d[v] = min(...)" }
  ],
  images: ["data:image/jpeg;base64,…"]       // at most 3, plus the paused frame
}
```

Limits: 6,000 characters of cue text (summaries beyond that), 3 slide images, outline of 20 titles. Time-intent patterns are in [ingestion](ingestion.md). The model adds `"sources": ["T1","S12"]` to its output; the gateway turns known tags into `citations` and drops the rest. If the lecture has no cues, answer from the frame and say the transcript is missing.

## K8 Answer cache

Add to the K6 migration:

```sql
create extension if not exists pg_trgm with schema extensions;
create table public.answer_cache (
  id bigint generated always as identity primary key,
  lecture_id uuid not null references public.lectures (id) on delete cascade,
  scope text not null,             -- 'seg:7' or 'win:1603-1903' rounded to 30 s
  content_version int not null,
  question_key text not null check (char_length(question_key) between 1 and 300),
  question_tag text check (char_length(question_tag) <= 80),
  answer text not null check (char_length(answer) <= 4000),
  citations jsonb not null default '[]',
  hits int not null default 0,
  unique (lecture_id, scope, content_version, question_key)
);
alter table public.answer_cache enable row level security;
revoke all on public.answer_cache from anon, authenticated;
grant select, insert, update on public.answer_cache to service_role;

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
```

- `question_key`: lowercase, punctuation removed, whitespace collapsed.
- Look up and store only when mode is `explain`, `history` is empty, there is no `selection`, `whiteboard` is false and `fresh` is not set.
- Check access to the lecture **before** the lookup, using the caller's token.
- `answer` is the step narrations joined. Record the question for insights on hits too.

## K1 Stage

Today a stage is `{ video, ink }`. It becomes the following, so `tutor.js` never cares what is on screen.

```js
{
  kind: "lecture" | "assignment" | "exam",
  id: "uuid or catalog id",
  ink: HTMLCanvasElement,           // overlay aligned with what is shown
  ready: () => boolean,
  snapshot: () => HTMLCanvasElement, // longest side ≤ 1280 px
  position: () => ({ atSec }) | ({}),
  selection: () => ({ x, y, w, h }) | null, // 0..1, origin top left
  pause: () => {},
  video?: HTMLVideoElement          // lectures only, for play and seek resets
}
```

The tutor sizes `ink` to the snapshot, so marks in 0..1 coordinates line up.

## K2 `teach`

`POST <supabase>/functions/v1/teach` with the existing headers. New fields are optional, so old clients keep working.

```json
{
  "authorized": true,
  "voice": "elevenlabs",
  "question": "Why does this term cancel?",
  "frame": "/9j/…",
  "board": { "nodes": [], "arrows": [] },
  "history": [],
  "whiteboard": false,
  "context": { "kind": "assignment", "id": "00000000-0000-4000-8000-0000000000a1", "atSec": 754.2 },
  "selection": { "x": 0.2, "y": 0.3, "w": 0.25, "h": 0.1 }
}
```

- `frame` is base64 JPEG without the data-URL prefix, at most 2,400,000 characters.
- `context.atSec` is for lectures only.

Response (teaching plan stays **version 1**, so the renderer needs no change):

```json
{
  "model": "…",
  "mode": "explain",
  "plan": {
    "version": 1,
    "steps": [
      { "narration": "Look at this term.", "commands": [], "mark": { "kind": "circle", "x1": 0.2, "y1": 0.3, "x2": 0.45, "y2": 0.4 } }
    ],
    "check": { "question": "What happens next?", "choices": ["It cancels", "It doubles"], "answer": 0, "hint": "Compare both sides." }
  },
  "voiceGrants": [],
  "citations": [ { "tag": "T1", "atSec": 1603, "label": "26:43" }, { "tag": "S12", "page": 12, "label": "Slide 12" } ],
  "cached": false
}
```

A cached reply has `cached: true`, `answer` (text) and `citations`, and **no `plan`**. The client shows the text with an "Explain again" button, which resends with `"fresh": true`.

Errors: `{ "error": "message for the student" }` with 400, 401, 422, 502 or 503.

**Mode is decided by the server.** It looks up `context.id` in `assignments`. A match gives `study` for kind `assignment` and `exam` for kind `exam`; otherwise `explain`. `context.kind` is never trusted.

| Mode | Prompt rule added to the current system prompt |
| --- | --- |
| `explain` | Explain in depth and draw the full idea |
| `study` | Give the basics only, draw a partial setup, end narration with one guiding question. Never state the solution |
| `exam` | Without an attempt in the question or history, ask for one and give no hints. With an attempt, give drawn feedback |

## K3 Metadata and recording

The model also returns `meta` beside `version`, `steps` and `check`. Add it to `teaching-schema.mjs`, which rejects unknown fields.

```json
"meta": {
  "topic": "Dijkstra relaxation",
  "questionTag": "Why relaxation can lower a distance",
  "category": "why"
}
```

- `topic` 1–60 characters, `questionTag` 1–80, never the student's wording.
- `category`: `explanation`, `why`, `how_to`, `example`, `definition`, `prerequisite`, `notation`, `other`.
- A missing or bad `meta` never fails the answer.
- The gateway removes `meta` before responding, in both `handler.mjs` and `worker/server.mjs`.
- Recording failures are logged and never block the answer.

| Mode | Write with the service role |
| --- | --- |
| `explain`, `context.id` is a lecture uuid | Insert into `lecture_questions`: `lecture_id`, `learner_key`, `at_sec`, `topic`, `question_tag`, `category`, `follow_up` (history not empty) |
| `study`, `exam` | `rpc("record_usage", { s: userId, a: assignmentId, m: mode, h: helpLevel, c: category, t: summary })` where `help_level` is `guiding_question` or `feedback` and `summary` is `questionTag` |

`learner_key = hex(HMAC_SHA256(LILY_LEARNER_KEY_SECRET, user_id + ":" + lecture_id))`. Environment: `LILY_LEARNER_KEY_SECRET` (set it), `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (provided to Edge Functions).

## K4 Database

Low priority. New file `supabase/migrations/20261129160000_assignments.sql`:

```sql
alter table public.lecture_questions add column category text
  check (category in ('explanation','why','how_to','example','definition','prerequisite','notation','other'));

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  kind text not null default 'assignment' check (kind in ('assignment','exam')),
  sheet_path text,
  due_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  student uuid not null references public.profiles (id) on delete cascade,
  answer text not null check (char_length(answer) between 1 and 20000),
  submitted_at timestamptz not null default now(),
  grade text check (char_length(grade) <= 20),
  feedback text check (char_length(feedback) <= 4000),
  unique (assignment_id, student)
);
create table public.usage_logs (
  code uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  student uuid not null references public.profiles (id) on delete cascade,
  unique (assignment_id, student)
);
create table public.usage_entries (
  id bigint generated always as identity primary key,
  code uuid not null references public.usage_logs (code) on delete cascade,
  created_at timestamptz not null default now(),
  mode text not null check (mode in ('study','exam')),
  help_level text not null check (help_level in ('guiding_question','feedback')),
  category text,
  summary text check (char_length(summary) <= 80)
);

alter table public.assignments enable row level security;
alter table public.submissions enable row level security;
alter table public.usage_logs enable row level security;
alter table public.usage_entries enable row level security;

create policy "Signed-in roles read assignments" on public.assignments for select to authenticated
  using (public.current_app_role() is not null);
create policy "Professors create assignments" on public.assignments for insert to authenticated
  with check (owner = auth.uid() and public.current_app_role() in ('professor','admin'));
create policy "Owners delete assignments" on public.assignments for delete to authenticated
  using (owner = auth.uid());
create policy "Students read their submission" on public.submissions for select to authenticated
  using (student = auth.uid());

revoke all on public.assignments, public.submissions, public.usage_logs, public.usage_entries from anon, authenticated;
grant select, delete on public.assignments to authenticated;
grant insert (title, kind, sheet_path, due_at) on public.assignments to authenticated;
grant select on public.submissions to authenticated;

create function public.owns_assignment(a uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.assignments where id = a
    and (owner = auth.uid() or public.current_app_role() = 'admin'))
$$;

create function public.submit_assignment(a uuid, body text) returns public.submissions
language plpgsql security definer set search_path = '' as $$
declare result public.submissions;
begin
  if public.current_app_role() is null then raise exception 'Sign in first.'; end if;
  if exists (select 1 from public.assignments where id = a and due_at < now()) then
    raise exception 'The deadline has passed.';
  end if;
  insert into public.submissions as s (assignment_id, student, answer)
  values (a, auth.uid(), body)
  on conflict (assignment_id, student) do update
    set answer = excluded.answer, submitted_at = now() where s.grade is null
  returning * into result;
  if result.id is null then raise exception 'This submission is already graded.'; end if;
  return result;
end $$;

create function public.my_usage(a uuid)
returns table (created_at timestamptz, mode text, help_level text, category text, summary text)
language sql stable security definer set search_path = '' as $$
  select e.created_at, e.mode, e.help_level, e.category, e.summary
  from public.usage_entries e join public.usage_logs l using (code)
  where l.assignment_id = a and l.student = auth.uid() order by e.id
$$;

create function public.record_usage(s uuid, a uuid, m text, h text, c text, t text) returns void
language plpgsql security definer set search_path = '' as $$
declare log uuid;
begin
  insert into public.usage_logs (assignment_id, student) values (a, s)
  on conflict (assignment_id, student) do update set student = excluded.student
  returning code into log;
  insert into public.usage_entries (code, mode, help_level, category, summary) values (log, m, h, c, t);
end $$;

create function public.list_submissions(a uuid)
returns table (id uuid, email text, answer text, submitted_at timestamptz, grade text, feedback text)
language sql stable security definer set search_path = '' as $$
  select s.id, p.email, s.answer, s.submitted_at, s.grade, s.feedback
  from public.submissions s join public.profiles p on p.id = s.student
  where s.assignment_id = a and public.owns_assignment(a) order by p.email
$$;

create function public.grade_submission(submission uuid, new_grade text, new_feedback text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.submissions set grade = new_grade, feedback = new_feedback
  where id = submission and public.owns_assignment(assignment_id);
  if not found then raise exception 'Submission not found.'; end if;
end $$;

-- Anonymised: no name, grade or time, and nothing until 3 students have submitted.
create function public.assignment_usage(a uuid)
returns table (code uuid, mode text, help_level text, category text, summary text)
language sql stable security definer set search_path = '' as $$
  select l.code, e.mode, e.help_level, e.category, e.summary
  from public.usage_logs l
  join public.submissions s on s.assignment_id = l.assignment_id and s.student = l.student
  join public.usage_entries e on e.code = l.code and e.created_at <= s.submitted_at
  where l.assignment_id = a and public.owns_assignment(a)
    and (select count(*) from public.submissions x where x.assignment_id = a) >= 3
  order by l.code, e.summary
$$;

revoke execute on function public.owns_assignment(uuid), public.submit_assignment(uuid, text),
  public.my_usage(uuid), public.record_usage(uuid, uuid, text, text, text, text),
  public.list_submissions(uuid), public.grade_submission(uuid, text, text),
  public.assignment_usage(uuid) from public, anon, authenticated;
grant execute on function public.submit_assignment(uuid, text), public.my_usage(uuid),
  public.list_submissions(uuid), public.grade_submission(uuid, text, text),
  public.assignment_usage(uuid) to authenticated;
grant execute on function public.record_usage(uuid, uuid, text, text, text, text) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sheets', 'sheets', false, 5242880, array['image/png','image/jpeg'])
on conflict (id) do nothing;
create policy "Professors upload sheets" on storage.objects for insert to authenticated
  with check (bucket_id = 'sheets' and public.current_app_role() in ('professor','admin'));
create policy "Signed-in roles read sheets" on storage.objects for select to authenticated
  using (bucket_id = 'sheets' and public.current_app_role() is not null);
```

Web calls:

| Call | Use |
| --- | --- |
| `from("assignments").select("*")` | List |
| `storage.from("sheets").upload(uuid + ".png", file)`, then insert with `sheet_path` | Create |
| `storage.from("sheets").createSignedUrl(path, 3600)` | Show the sheet. Set `crossOrigin = "anonymous"` on the image so it can be captured |
| `rpc("submit_assignment", { a, body })`, `rpc("my_usage", { a })` | Student |
| `rpc("list_submissions", { a })`, `rpc("grade_submission", { submission, new_grade, new_feedback })` | Grading |
| `rpc("assignment_usage", { a })` | Anonymised AI usage |

## K5 Web components

Routes: `#/assignments`, `#/assignment/<id>`, `#/teach/assignments`.

| File | Export and props | Owner |
| --- | --- | --- |
| `react/AssignmentList.jsx` | `<AssignmentList account />` | A |
| `react/Assignment.jsx` | `<Assignment account id onStage />` renders the sheet and `<SubmitPanel />` | A |
| `react/SubmitPanel.jsx` | `<SubmitPanel account assignmentId />` answer, submit, grade, own usage log | C |
| `react/TeachAssignments.jsx` | `<TeachAssignments account />` create, grade, AI usage | D |

## Fixtures

```js
export const assignment = { id: "00000000-0000-4000-8000-0000000000a1", title: "Sheet 3", kind: "assignment", sheet_path: "sheet3.png", due_at: null };
export const myUsage = [{ created_at: "2026-11-29T10:00:00Z", mode: "study", help_level: "guiding_question", category: "how_to", summary: "How to start the relaxation step" }];
export const submissions = [{ id: "s1", email: "student@example.test", answer: "…", submitted_at: "2026-11-29T10:05:00Z", grade: null, feedback: null }];
export const usage = [{ code: "c1", mode: "study", help_level: "guiding_question", category: "how_to", summary: "How to start the relaxation step" }];
```

The K2 response above is the fixture for the tutor.
