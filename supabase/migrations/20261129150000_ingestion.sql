-- Lecture ingestion: optional slides per lecture, generated transcript cues,
-- slide-aligned timeline segments and ingestion status.
-- Builds on 20261129120000_roles_and_lecture_library.sql.
-- A lecture's files may total 75 MiB: video up to 50 MiB (the Free plan's
-- per-file cap) plus a slide PDF in the rest.

alter table public.lectures
  add column slides_bytes bigint check (slides_bytes between 1 and 52428800),
  add constraint lectures_total_size
    check (video_bytes + coalesce(slides_bytes, 0) <= 78643200);
alter table public.lectures
  add column slides_path text generated always as (
    case when slides_bytes is not null then id::text || '/slides.pdf' end
  ) stored;
grant insert (slides_bytes) on table public.lectures to authenticated;

-- Timeline ----------------------------------------------------------------

create table public.lecture_slides (
  lecture_id uuid not null references public.lectures (id) on delete cascade,
  page int not null check (page between 1 and 500),
  body text not null check (char_length(body) <= 4000),
  primary key (lecture_id, page)
);
create table public.lecture_cues (
  lecture_id uuid not null references public.lectures (id) on delete cascade,
  start_sec numeric(7, 1) not null check (start_sec >= 0),
  end_sec numeric(7, 1) not null,
  body text not null check (char_length(body) between 1 and 1000),
  primary key (lecture_id, start_sec),
  check (end_sec > start_sec)
);
create table public.lecture_segments (
  lecture_id uuid not null references public.lectures (id) on delete cascade,
  seq int not null,
  start_sec numeric(7, 1) not null check (start_sec >= 0),
  end_sec numeric(7, 1) not null,
  slide_page int,
  title text check (char_length(title) <= 120),
  summary text check (char_length(summary) <= 600),
  primary key (lecture_id, seq),
  check (end_sec > start_sec)
);
create table public.lecture_ingestions (
  lecture_id uuid primary key references public.lectures (id) on delete cascade,
  status text not null check (status in ('running', 'ready', 'failed')),
  error text check (char_length(error) <= 300),
  updated_at timestamptz not null default now()
);

create function public.owns_lecture(l uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.lectures
    where id = l and owner = auth.uid()
      and public.current_app_role() in ('professor', 'admin')
  )
$$;
revoke execute on function public.owns_lecture(uuid) from public, anon, authenticated;
grant execute on function public.owns_lecture(uuid) to authenticated;

-- Anyone who can read the lecture can read its timeline (the subquery applies
-- the lectures policy). Only the owning professor writes it.
do $$
declare t text;
begin
  foreach t in array array['lecture_slides', 'lecture_cues', 'lecture_segments', 'lecture_ingestions']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('grant select on table public.%I to service_role', t);
    execute format(
      'create policy "Read with the lecture" on public.%I for select to authenticated
       using (exists (select 1 from public.lectures l where l.id = lecture_id))', t);
    execute format(
      'create policy "Owner adds" on public.%I for insert to authenticated
       with check (public.owns_lecture(lecture_id))', t);
    execute format(
      'create policy "Owner updates" on public.%I for update to authenticated
       using (public.owns_lecture(lecture_id)) with check (public.owns_lecture(lecture_id))', t);
    execute format(
      'create policy "Owner removes" on public.%I for delete to authenticated
       using (public.owns_lecture(lecture_id))', t);
  end loop;
end $$;

-- Slide files -------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lecture-slides', 'lecture-slides', false, 52428800, array['application/pdf'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.is_lecture_file(item public.lectures, bucket text, object_name text)
returns boolean language sql immutable set search_path = '' as $$
  select (bucket = 'lectures' and object_name = item.video_path)
    or (bucket = 'lecture-captions' and object_name is not distinct from item.transcript_path)
    or (bucket = 'lecture-slides' and object_name is not distinct from item.slides_path)
$$;

-- A draft with slides can store up to both bucket caps before it publishes, so
-- it reserves that much.
create or replace function public.lecture_storage_used() returns bigint
language sql stable security definer set search_path = '' as $$
  select
    coalesce((
      select sum(greatest(
        case when l.published_at is null
          then public.lecture_draft_reservation(l.transcript_bytes is not null)
            + case when l.slides_bytes is null then 0 else 52428800 end
          else l.video_bytes + coalesce(l.transcript_bytes, 0) + coalesce(l.slides_bytes, 0)
        end,
        coalesce(public.lecture_file_size('lectures', l.video_path), 0)
          + coalesce(public.lecture_file_size('lecture-captions', l.transcript_path), 0)
          + coalesce(public.lecture_file_size('lecture-slides', l.slides_path), 0)
      ))
      from public.lectures l
    ), 0)
    + coalesce((
      select sum((o.metadata ->> 'size')::bigint)
      from storage.objects o
      where (o.bucket_id = 'lectures'
          and not exists (select 1 from public.lectures l where l.video_path = o.name))
        or (o.bucket_id = 'lecture-captions'
          and not exists (select 1 from public.lectures l where l.transcript_path = o.name))
        or (o.bucket_id = 'lecture-slides'
          and not exists (select 1 from public.lectures l where l.slides_path = o.name))
    ), 0)
$$;

create or replace function public.enforce_lecture_budget() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('public.lectures.budget'));
  if exists (select 1 from public.lectures l where l.owner = new.owner and l.published_at is null) then
    raise exception 'Finish or delete your incomplete upload first.';
  end if;
  if public.lecture_storage_used()
      + public.lecture_draft_reservation(new.transcript_bytes is not null)
      + (case when new.slides_bytes is null then 0 else 52428800 end)
      > public.lecture_storage_budget() then
    raise exception 'The lecture library is full. Delete a lecture to make room.';
  end if;
  return new;
end
$$;

-- Publishing also checks the slide file against its declared size.
create function public.check_published_slides() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.published_at is not null and old.published_at is null and new.slides_bytes is not null
    and public.lecture_file_size('lecture-slides', old.slides_path) is distinct from new.slides_bytes
  then
    raise exception 'The uploaded slides do not match the declared file. Upload them again.';
  end if;
  return new;
end
$$;
create trigger check_published_slides
  before update on public.lectures
  for each row execute function public.check_published_slides();
revoke execute on function public.check_published_slides() from public, anon, authenticated;

drop policy "Professors upload files for their lecture drafts" on storage.objects;
drop policy "Signed-in users read lecture files they can see" on storage.objects;
drop policy "Owners and admins delete lecture files" on storage.objects;
create policy "Professors upload files for their lecture drafts"
  on storage.objects for insert to authenticated
  with check (
    bucket_id in ('lectures', 'lecture-captions', 'lecture-slides')
    and public.can_upload_lecture_file(bucket_id, name)
  );
create policy "Signed-in users read lecture files they can see"
  on storage.objects for select to authenticated
  using (
    bucket_id in ('lectures', 'lecture-captions', 'lecture-slides')
    and public.can_read_lecture_file(bucket_id, name)
  );
create policy "Owners and admins delete lecture files"
  on storage.objects for delete to authenticated
  using (
    bucket_id in ('lectures', 'lecture-captions', 'lecture-slides')
    and public.can_delete_lecture_file(bucket_id, name)
  );
