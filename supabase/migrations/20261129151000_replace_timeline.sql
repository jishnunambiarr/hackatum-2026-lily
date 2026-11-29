-- Replaces a lecture's cues or segments in one transaction, so a failed
-- reprocessing attempt keeps the previous timeline. Security invoker: the
-- caller's row-level security policies still decide what may be changed.

create function public.replace_lecture_cues(lecture uuid, items jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not public.owns_lecture(lecture) then
    raise exception 'Only the lecture''s professor can change its transcript.';
  end if;
  delete from public.lecture_cues where lecture_id = lecture;
  insert into public.lecture_cues (lecture_id, start_sec, end_sec, body)
  select lecture, r.start_sec, r.end_sec, r.body
  from jsonb_to_recordset(items) as r(start_sec numeric, end_sec numeric, body text);
end
$$;

create function public.replace_lecture_segments(lecture uuid, items jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not public.owns_lecture(lecture) then
    raise exception 'Only the lecture''s professor can change its chapters.';
  end if;
  delete from public.lecture_segments where lecture_id = lecture;
  insert into public.lecture_segments
    (lecture_id, seq, start_sec, end_sec, slide_page, title, summary)
  select lecture, r.seq, r.start_sec, r.end_sec, r.slide_page, r.title, r.summary
  from jsonb_to_recordset(items) as r(
    seq int, start_sec numeric, end_sec numeric, slide_page int, title text, summary text
  );
end
$$;

revoke execute on function
  public.replace_lecture_cues(uuid, jsonb),
  public.replace_lecture_segments(uuid, jsonb)
from public, anon;
grant execute on function
  public.replace_lecture_cues(uuid, jsonb),
  public.replace_lecture_segments(uuid, jsonb)
to authenticated;
