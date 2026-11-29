-- Roles, onboarding and the professor-managed lecture library.
-- Spec: docs/specs/roles-and-lecture-uploads.md
-- Every rule below is enforced in the database or Storage, never only in the browser.

-- ---------------------------------------------------------------------------
-- Limits. Keep these and the column checks below in sync with
-- worker/web/upload-checks.mjs: 50 MiB per video, 1 MiB per transcript.
-- ---------------------------------------------------------------------------

-- 900 MiB leaves headroom under a 1 GB Storage quota.
create function public.lecture_storage_budget() returns bigint
language sql immutable set search_path = '' as $$ select 943718400::bigint $$;

-- ---------------------------------------------------------------------------
-- Roles
-- ---------------------------------------------------------------------------

create type public.app_role as enum ('student', 'professor', 'admin');

-- Emails that become admins. Only the SQL editor or service role can read or change it.
create table public.admin_emails (
  email text primary key check (email = lower(btrim(email)) and email like '%@%')
);
alter table public.admin_emails enable row level security;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  -- null until the user finishes onboarding.
  role public.app_role,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create function public.current_app_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid()
$$;

create policy "Users read their own profile and admins read all"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.current_app_role()) = 'admin');
-- No insert, update or delete policies: profiles change only through the functions below.

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, role)
  values (
    new.id,
    lower(coalesce(new.email, '')),
    case when exists (select 1 from public.admin_emails a where a.email = lower(new.email))
      then 'admin'::public.app_role end
  );
  return new;
end
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.handle_user_email_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = lower(coalesce(new.email, '')) where id = new.id;
  return new;
end
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function public.handle_user_email_change();

-- Adding an email promotes an existing account. Removing it sends that account back to onboarding.
create function public.sync_admin_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.profiles set role = 'admin' where email = new.email;
  else
    update public.profiles set role = null where email = old.email and role = 'admin';
  end if;
  return null;
end
$$;

create trigger on_admin_email_changed
  after insert or delete on public.admin_emails
  for each row execute function public.sync_admin_email();

-- Accounts created before this migration.
insert into public.profiles (id, email, role)
select
  u.id,
  lower(coalesce(u.email, '')),
  case when exists (select 1 from public.admin_emails a where a.email = lower(u.email))
    then 'admin'::public.app_role end
from auth.users u
on conflict (id) do nothing;

-- Onboarding: a user without a role picks student or professor once.
create function public.choose_role(requested public.app_role) returns public.app_role
language plpgsql security definer set search_path = '' as $$
declare
  chosen public.app_role;
begin
  if requested is null or requested not in ('student', 'professor') then
    raise exception 'Choose student or professor.';
  end if;
  update public.profiles set role = requested
  where id = auth.uid() and role is null
  returning role into chosen;
  if chosen is null then
    raise exception 'Your role is already set. Ask an admin to change it.';
  end if;
  return chosen;
end
$$;

create function public.set_user_role(target uuid, new_role public.app_role) returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare
  updated public.profiles;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Only admins can change roles.';
  end if;
  if target = auth.uid() then
    raise exception 'Admins cannot change their own role.';
  end if;
  if new_role is null then
    raise exception 'Choose a role.';
  end if;
  update public.profiles set role = new_role where id = target returning * into updated;
  if updated.id is null then
    raise exception 'User not found.';
  end if;
  return updated;
end
$$;

-- ---------------------------------------------------------------------------
-- Lecture library
-- ---------------------------------------------------------------------------

create table public.lectures (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  video_type text not null check (video_type in ('video/mp4', 'video/webm')),
  video_bytes bigint not null check (video_bytes between 1 and 52428800),
  transcript_bytes bigint check (transcript_bytes between 1 and 1048576),
  video_path text generated always as (
    id::text || '/video.' || case video_type when 'video/mp4' then 'mp4' else 'webm' end
  ) stored,
  transcript_path text generated always as (
    case when transcript_bytes is not null then id::text || '/captions.vtt' end
  ) stored,
  -- null while the files upload. Students only see published lectures.
  published_at timestamptz,
  created_at timestamptz not null default now()
);
create index lectures_owner_idx on public.lectures (owner);
alter table public.lectures enable row level security;

create policy "Signed-in users read published lectures, owners and admins read drafts"
  on public.lectures for select to authenticated
  using (
    (published_at is not null and (select public.current_app_role()) is not null)
    or owner = (select auth.uid())
    or (select public.current_app_role()) = 'admin'
  );

create policy "Professors and admins reserve their own lectures"
  on public.lectures for insert to authenticated
  with check (
    owner = (select auth.uid())
    and published_at is null
    and (select public.current_app_role()) in ('professor', 'admin')
  );

create policy "Owners and admins delete lectures"
  on public.lectures for delete to authenticated
  using (
    (owner = (select auth.uid()) and (select public.current_app_role()) in ('professor', 'admin'))
    or (select public.current_app_role()) = 'admin'
  );
-- No update policy: publishing goes through publish_lecture.

-- Size Storage recorded for one object, or null if it is not uploaded.
create function public.lecture_file_size(bucket text, object_name text) returns bigint
language sql stable security definer set search_path = '' as $$
  select (o.metadata ->> 'size')::bigint
  from storage.objects o
  where o.bucket_id = bucket and o.name = object_name
$$;

-- An open draft reserves the most Storage will accept for it (the bucket caps),
-- so no upload can push the library past its budget before publish_lecture
-- checks the declared sizes.
create function public.lecture_draft_reservation(has_transcript boolean) returns bigint
language sql immutable set search_path = '' as $$
  select 52428800::bigint + case when has_transcript then 1048576 else 0 end
$$;

-- Bytes counted against the budget. A draft counts its full reservation. A
-- published lecture counts the larger of what it declared and what Storage
-- holds. Objects no lecture references (for example after a failed cleanup)
-- count too.
create function public.lecture_storage_used() returns bigint
language sql stable security definer set search_path = '' as $$
  select
    coalesce((
      select sum(greatest(
        case when l.published_at is null
          then public.lecture_draft_reservation(l.transcript_bytes is not null)
          else l.video_bytes + coalesce(l.transcript_bytes, 0)
        end,
        coalesce(public.lecture_file_size('lectures', l.video_path), 0)
          + coalesce(public.lecture_file_size('lecture-captions', l.transcript_path), 0)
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
    ), 0)
$$;

create function public.lecture_storage_usage() returns table (used bigint, budget bigint)
language sql stable security definer set search_path = '' as $$
  select public.lecture_storage_used(), public.lecture_storage_budget()
  where public.current_app_role() in ('professor', 'admin')
$$;

create function public.enforce_lecture_budget() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Serialize reservations so two uploads cannot both squeeze under the budget.
  perform pg_advisory_xact_lock(hashtext('public.lectures.budget'));
  -- One open draft per owner keeps reservations from crowding out other professors.
  if exists (select 1 from public.lectures l where l.owner = new.owner and l.published_at is null) then
    raise exception 'Finish or delete your incomplete upload first.';
  end if;
  if public.lecture_storage_used()
      + public.lecture_draft_reservation(new.transcript_bytes is not null)
      > public.lecture_storage_budget() then
    raise exception 'The lecture library is full. Each upload needs 50 MB free while it uploads. Delete a lecture to make room.';
  end if;
  return new;
end
$$;

create trigger enforce_lecture_budget
  before insert on public.lectures
  for each row execute function public.enforce_lecture_budget();

-- Publishes a draft once Storage holds exactly the declared files.
create function public.publish_lecture(lecture uuid) returns public.lectures
language plpgsql security definer set search_path = '' as $$
declare
  item public.lectures;
  stored_size bigint;
  stored_type text;
begin
  -- The owner may have been demoted since reserving the draft.
  if public.current_app_role() is null or public.current_app_role() not in ('professor', 'admin') then
    raise exception 'Only professors and admins can publish lectures.';
  end if;
  select * into item from public.lectures
  where id = lecture and owner = auth.uid() and published_at is null
  for update;
  if item.id is null then
    raise exception 'Lecture draft not found.';
  end if;

  select (o.metadata ->> 'size')::bigint, split_part(o.metadata ->> 'mimetype', ';', 1)
  into stored_size, stored_type
  from storage.objects o
  where o.bucket_id = 'lectures' and o.name = item.video_path;
  if stored_size is distinct from item.video_bytes or stored_type is distinct from item.video_type then
    raise exception 'The uploaded video does not match the declared file. Upload it again.';
  end if;

  if item.transcript_path is not null then
    select (o.metadata ->> 'size')::bigint, split_part(o.metadata ->> 'mimetype', ';', 1)
    into stored_size, stored_type
    from storage.objects o
    where o.bucket_id = 'lecture-captions' and o.name = item.transcript_path;
    if stored_size is distinct from item.transcript_bytes or stored_type is distinct from 'text/vtt' then
      raise exception 'The uploaded transcript does not match the declared file. Upload it again.';
    end if;
  end if;

  update public.lectures set published_at = now() where id = item.id returning * into item;
  return item;
end
$$;

-- ---------------------------------------------------------------------------
-- Storage
-- ---------------------------------------------------------------------------

-- Private buckets. Storage enforces each per-file cap and allowed type while it
-- receives the bytes, so captions cannot exceed 1 MiB even in a draft.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('lectures', 'lectures', false, 52428800, array['video/mp4', 'video/webm']),
  ('lecture-captions', 'lecture-captions', false, 1048576, array['text/vtt'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Whether a bucket and object name are one of this lecture's files.
create function public.is_lecture_file(item public.lectures, bucket text, object_name text) returns boolean
language sql immutable set search_path = '' as $$
  select (bucket = 'lectures' and object_name = item.video_path)
    or (bucket = 'lecture-captions' and object_name is not distinct from item.transcript_path)
$$;

create function public.can_upload_lecture_file(bucket text, object_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_app_role() in ('professor', 'admin')
    -- Once stored bytes pass the budget, no more uploads until something is deleted.
    and public.lecture_storage_used() <= public.lecture_storage_budget()
    and exists (
      select 1 from public.lectures l
      where l.owner = auth.uid()
        and l.published_at is null
        and public.is_lecture_file(l, bucket, object_name)
    )
$$;

create function public.can_read_lecture_file(bucket text, object_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.lectures l
    where public.is_lecture_file(l, bucket, object_name)
      and (
        (l.published_at is not null and public.current_app_role() is not null)
        or l.owner = auth.uid()
        or public.current_app_role() = 'admin'
      )
  )
$$;

create function public.can_delete_lecture_file(bucket text, object_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.lectures l
    where public.is_lecture_file(l, bucket, object_name)
      and (
        (l.owner = auth.uid() and public.current_app_role() in ('professor', 'admin'))
        or public.current_app_role() = 'admin'
      )
  )
$$;

create policy "Professors upload files for their lecture drafts"
  on storage.objects for insert to authenticated
  with check (
    bucket_id in ('lectures', 'lecture-captions')
    and public.can_upload_lecture_file(bucket_id, name)
  );

create policy "Signed-in users read lecture files they can see"
  on storage.objects for select to authenticated
  using (
    bucket_id in ('lectures', 'lecture-captions')
    and public.can_read_lecture_file(bucket_id, name)
  );

create policy "Owners and admins delete lecture files"
  on storage.objects for delete to authenticated
  using (
    bucket_id in ('lectures', 'lecture-captions')
    and public.can_delete_lecture_file(bucket_id, name)
  );
-- No update policy: files are never overwritten, so a published file cannot be swapped.

-- ---------------------------------------------------------------------------
-- Data API privileges. Granted explicitly so the app works on projects with
-- automatic API grants disabled, and so nothing broader is exposed where
-- they are enabled.
-- ---------------------------------------------------------------------------

revoke all on table public.admin_emails, public.profiles, public.lectures from anon, authenticated;
grant select on table public.profiles to authenticated;
grant select, delete on table public.lectures to authenticated;
-- Owner and publication come from defaults and publish_lecture, never the client.
grant insert (id, title, video_type, video_bytes, transcript_bytes) on table public.lectures to authenticated;

revoke execute on function
  public.lecture_storage_budget(),
  public.current_app_role(),
  public.handle_new_user(),
  public.handle_user_email_change(),
  public.sync_admin_email(),
  public.choose_role(public.app_role),
  public.set_user_role(uuid, public.app_role),
  public.lecture_file_size(text, text),
  public.lecture_draft_reservation(boolean),
  public.lecture_storage_used(),
  public.lecture_storage_usage(),
  public.enforce_lecture_budget(),
  public.publish_lecture(uuid),
  public.is_lecture_file(public.lectures, text, text),
  public.can_upload_lecture_file(text, text),
  public.can_read_lecture_file(text, text),
  public.can_delete_lecture_file(text, text)
from public, anon, authenticated;
grant execute on function
  public.current_app_role(),
  public.choose_role(public.app_role),
  public.set_user_role(uuid, public.app_role),
  public.lecture_storage_usage(),
  public.publish_lecture(uuid),
  public.is_lecture_file(public.lectures, text, text),
  public.can_upload_lecture_file(text, text),
  public.can_read_lecture_file(text, text),
  public.can_delete_lecture_file(text, text)
to authenticated;
