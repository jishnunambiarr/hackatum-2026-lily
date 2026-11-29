# Assign roles and let professors upload lectures

**Implemented for review.** [Issue #10](https://github.com/jishnunambiarr/hackatum-2026-lily/issues/10) · [Architecture decision](../decisions/005-supabase-lecture-library.md) · [Deployment notes](../deploy-supabase-roles.md)

After signing in, every user is a **student**, **professor** or **admin**. On first sign-in a user picks student or professor. Admins come from an `admin_emails` list kept in the database. Professors and admins get a **Professor uploads** page. Admins also get a **Users** page for changing roles. Videos live in a private `lectures` Storage bucket and transcripts in a private `lecture-captions` bucket. Every signed-in user can watch published lectures. This mode applies when Supabase is configured. The local demo keeps its unauthenticated library.

## Upload rules

| Rule | Browser ([upload-checks.mjs](../../worker/web/upload-checks.mjs), [professor.js](../../worker/web/professor.js)) | Supabase ([migration](../../supabase/migrations/20261129120000_roles_and_lecture_library.sql)) |
| --- | --- | --- |
| Video is `.mp4` or `.webm` | Extension, reported type, file signature, and a test load in the browser | `video_type` check, bucket allowed MIME types |
| Video ≤ 200 MiB | Size check | Column check, bucket file size limit |
| Slide PDF ≤ 50 MiB | Size and PDF signature checks | Column check, slide bucket size and MIME limits |
| Transcript is `.vtt` or `.srt` and parses | Parses it and converts SRT to WebVTT | Caption bucket allows `text/vtt` only |
| Transcript ≤ 1 MiB | Size check before and after conversion | Column check, caption bucket file size limit |
| Library ≤ 900 MiB | Shows usage | Reservation trigger with an advisory lock. An open draft reserves the full bucket caps (200 MiB, plus 50 MiB with slides and 1 MiB with a transcript) until it publishes, so no upload can pass the budget. Published lectures count the larger of declared and stored bytes. Each owner has at most one open draft |
| Only professors and admins upload | Page hidden for students | Table and Storage policies |

An upload reserves a `lectures` row with its declared sizes, uploads the files to paths derived from that row, then calls `publish_lecture`. That function rechecks that the caller is still a professor or admin, and compares the stored size and MIME type with the reservation. Students only see published lectures. Files can't be overwritten. If any step fails, the browser deletes the draft and its files.

## Acceptance evidence

| Action | Expected result | Evidence |
| --- | --- | --- |
| A new user onboards as a student | Library and player only. Direct uploads are refused | `roles.spec.mjs`, `roles_and_lectures.test.sql` |
| An allowlisted email signs in | Admin without onboarding. Can change other users' roles, not their own | `roles.spec.mjs`, pgTAP |
| A professor uploads a WebM with an SRT transcript | It plays for students with captions, and Ask works on the cross-origin frame | `roles.spec.mjs`, plus a manual run against a local Supabase stack |
| Upload a `.mov`, a 60 MB video, a renamed text file or an unparseable transcript | A specific message. Nothing is stored | `upload-checks.test.mjs`, `roles.spec.mjs`, pgTAP |
| Upload past the 900 MiB budget | "The lecture library is full" | pgTAP, `roles.spec.mjs` |

Run the database tests with `supabase start` then `supabase test db`.

## Deferred

- The `teach` function accepts any signed-in user, including one who hasn't picked a role yet.
- Orphaned files from a failed cleanup count against the budget but aren't removed automatically.
- No transcript-aware tutoring yet. Captions are only displayed.
