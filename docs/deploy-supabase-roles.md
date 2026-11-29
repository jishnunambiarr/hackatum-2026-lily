# Deploying roles and the lecture library

For the owner of the Supabase project. Do these steps once per project, in order. The [spec](specs/roles-and-lecture-uploads.md) describes the behavior.

## 1. Apply the migration

From the repository root, with an authenticated Supabase CLI:

```sh
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
```

This applies `supabase/migrations/20261129120000_roles_and_lecture_library.sql`. It creates:

- the `profiles`, `admin_emails` and `lectures` tables, all with row-level security
- three private Storage buckets: `lectures` (MP4 and WebM, 200 MiB per file), `lecture-slides` (PDF, 50 MiB per file) and `lecture-captions` (WebVTT, 1 MiB per file)
- the Storage policies and the functions the app calls

Existing accounts get a profile without a role. They choose one the next time they sign in.

## 2. Add admin emails

In **SQL Editor**, run one insert per admin. Use lowercase emails:

```sql
insert into public.admin_emails (email) values ('someone@example.com');
```

An account with that email becomes admin immediately, or when it is created later. Deleting the row sends the account back to onboarding. Keep this list out of Git. Admins can change anyone else's role in the app's **Users** page, but not their own.

## 3. Check project settings

- **Authentication → Sign In / Providers:** keep public signups disabled and invite each demo user from **Authentication → Users**. Any invited user can choose *professor* at onboarding, so only invite people you trust to upload. To change someone afterwards, use the Users page.
- **Storage → Settings:** the global upload limit must be at least 200 MiB. This requires a plan that supports files above 50 MB.
- **Billing / Usage:** the app keeps the library under 900 MiB (about 944 MB), leaving headroom under the Free plan's 1 GB of Storage. To change the budget, edit `lecture_storage_budget()` in a new migration and `STORAGE_BUDGET_BYTES` in `worker/web/upload-checks.mjs`.

## 4. Configure the studio

No new variables. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` as before: in Vercel's Production and Preview environments for the hosted website (then redeploy), or in `.env.local` for the Node studio. With them set, the library comes from Supabase Storage and the Node studio turns off its unauthenticated `.lily-library/` upload. The Vercel content security policy already allows media from `*.supabase.co`. The `teach` Edge Function is unchanged and needs no redeploy.

## 5. Smoke test

1. Sign in as an admin. **Professor uploads** and **Users** appear in the header.
2. Invite a test account, sign in as it and choose *student*. Only the lecture studio is available.
3. As a professor, upload a short `.webm` or H.264 `.mp4` with a `.vtt` or `.srt` transcript. It appears in **Your lectures**.
4. As the student, open it from the library. Captions show, and Ask Lily works on a paused frame.

## Troubleshooting

- **"Storage refused the video: mime type … is not supported":** the file isn't MP4 or WebM. Re-encode it with the ffmpeg command on the upload page.
- **"The lecture library is full":** delete lectures from **Your lectures**. The admin can delete anyone's lectures with the same delete calls.
- **A lecture shows "upload incomplete":** the browser closed mid-upload. Delete it and upload again.
- **Video won't play for students:** they need a browser that plays the codec. H.264/AAC MP4 or VP9/Opus WebM work in current Chrome, Edge, Firefox and Safari.

## Rolling back

There is no down migration. To remove the feature from a demo project, first empty and delete the `lectures` and `lecture-captions` buckets in **Storage**. Then run the script below in **SQL Editor**.

Drop the `auth.users` triggers first. Their functions reference `public.profiles` in their bodies, which PostgreSQL does not track as a dependency. Dropping only the tables would break every later sign-up and email change.

```sql
begin;
drop trigger if exists on_auth_user_created on auth.users;
drop trigger if exists on_auth_user_email_changed on auth.users;
drop function if exists public.handle_new_user(), public.handle_user_email_change();

drop policy if exists "Professors upload files for their lecture drafts" on storage.objects;
drop policy if exists "Signed-in users read lecture files they can see" on storage.objects;
drop policy if exists "Owners and admins delete lecture files" on storage.objects;

drop table if exists public.lectures, public.profiles, public.admin_emails cascade;
drop function if exists
  public.lecture_storage_budget(),
  public.current_app_role(),
  public.sync_admin_email(),
  public.choose_role(public.app_role),
  public.set_user_role(uuid, public.app_role),
  public.lecture_file_size(text, text),
  public.lecture_draft_reservation(boolean),
  public.lecture_storage_used(),
  public.lecture_storage_usage(),
  public.enforce_lecture_budget(),
  public.can_upload_lecture_file(text, text),
  public.can_read_lecture_file(text, text),
  public.can_delete_lecture_file(text, text)
  cascade;
drop type if exists public.app_role cascade;
delete from supabase_migrations.schema_migrations where version = '20261129120000';
commit;
```

Afterwards, create a throwaway user in **Authentication → Users**, check that it succeeds, then delete it. If you reinstall the feature, `supabase db push` can apply the migration again.
