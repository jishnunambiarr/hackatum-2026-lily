create table public.courses (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200)
);
alter table public.lectures add column course_id uuid references public.courses (id) on delete set null;

create table public.subscriptions (
  student uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  primary key (student, course_id)
);

alter table public.courses enable row level security;
alter table public.subscriptions enable row level security;
revoke all on public.courses, public.subscriptions from anon, authenticated;
grant select, insert, delete on public.courses, public.subscriptions to authenticated;
grant select on public.courses to service_role;
grant update (course_id) on public.lectures to authenticated;

-- The timeline migration defines owns_lecture for the lecture’s current owner.
create policy "Owners set the course" on public.lectures for update to authenticated
  using (public.owns_lecture(id)) with check (public.owns_lecture(id)
    and (course_id is null or exists (select 1 from public.courses c where c.id = course_id and c.owner = auth.uid())));
create policy "Roles read courses" on public.courses for select to authenticated
  using (public.current_app_role() is not null);
create policy "Professors create courses" on public.courses for insert to authenticated
  with check (owner = auth.uid() and public.current_app_role() in ('professor','admin'));
create policy "Owners delete courses" on public.courses for delete to authenticated using (owner = auth.uid());
create policy "Own subscriptions read" on public.subscriptions for select to authenticated using (student = auth.uid());
create policy "Own subscriptions add" on public.subscriptions for insert to authenticated
  with check (student = auth.uid() and public.current_app_role() is not null);
create policy "Own subscriptions remove" on public.subscriptions for delete to authenticated using (student = auth.uid());
alter table public.lectures add column week_no integer check (week_no > 0);
grant update (week_no) on public.lectures to authenticated;
