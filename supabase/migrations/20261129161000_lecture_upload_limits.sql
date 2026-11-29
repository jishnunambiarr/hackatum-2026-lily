alter table public.lectures
  drop constraint lectures_video_bytes_check,
  add constraint lectures_video_bytes_check check (video_bytes between 1 and 209715200),
  drop constraint lectures_total_size;

-- The independent video and slide checks allow up to 250 MiB together.
update storage.buckets set file_size_limit = 209715200 where id = 'lectures';

create or replace function public.lecture_draft_reservation(has_transcript boolean) returns bigint
language sql immutable set search_path = '' as $$
  select 209715200::bigint + case when has_transcript then 1048576 else 0 end
$$;
