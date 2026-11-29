alter table public.lecture_questions add column category text
  check (category in ('explanation','why','how_to','example','definition','prerequisite','notation','other'));

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  kind text not null default 'assignment' check (kind in ('assignment','exam')),
  course_id uuid not null references public.courses(id) on delete cascade,
  week_no integer not null default 1 check (week_no > 0),
  lecture_example text check (char_length(lecture_example) <= 1200),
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
  with check (owner = auth.uid() and public.current_app_role() in ('professor','admin') and exists (select 1 from public.courses c where c.id = course_id and c.owner = auth.uid()));
create policy "Owners delete assignments" on public.assignments for delete to authenticated
  using (owner = auth.uid());
create policy "Students read their submission" on public.submissions for select to authenticated
  using (student = auth.uid());

revoke all on public.assignments, public.submissions, public.usage_logs, public.usage_entries from anon, authenticated;
grant select, delete on public.assignments to authenticated;
grant insert (lecture_example, course_id, week_no, title, kind, sheet_path, due_at) on public.assignments to authenticated;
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

-- Return only categories shared by at least three learners who submitted.
create function public.assignment_usage(a uuid)
returns table (mode text, help_level text, category text, learner_count bigint)
language sql stable security definer set search_path = '' as $$
  select e.mode, e.help_level, e.category, count(distinct l.student) as learner_count
  from public.usage_logs l
  join public.submissions s on s.assignment_id = l.assignment_id and s.student = l.student
  join public.usage_entries e on e.code = l.code and e.created_at <= s.submitted_at
  where l.assignment_id = a and public.owns_assignment(a)
  group by e.mode, e.help_level, e.category
  having count(distinct l.student) >= 3
  order by learner_count desc, e.mode, e.help_level, e.category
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

create policy "Remove own sheet upload" on storage.objects for delete to authenticated using (bucket_id = 'sheets' and owner_id = auth.uid()::text);
