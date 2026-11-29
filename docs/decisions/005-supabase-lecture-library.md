# Store lectures in Supabase Storage behind database roles

**Proposed for review.** [Feature spec](../specs/roles-and-lecture-uploads.md) · Builds on [Supabase tutoring](004-supabase-tutoring.md)

Lectures were stored on the studio computer, and anyone using the studio could upload. Professors now need their own upload page, students must not upload, and the library has to be shared by every signed-in user within the 1 GB Free plan Storage quota.

The proposal is to keep roles in a `profiles` table and enforce them with row-level security and Storage policies. Browsers upload directly to private buckets with the user's session. Videos and captions use separate buckets so Storage enforces each file cap while it receives the bytes. A reservation row carries the declared sizes so a trigger can enforce the total budget, and `publish_lecture` checks the stored objects before students can see them. Students stream through short-lived signed URLs, which Storage serves with CORS, so the player can still read frames for Ask.

Alternatives:

- **Upload through the Node server or an Edge Function.** This allows server-side inspection of the bytes, but streams up to 50 MB per file through a function with tight limits and a second credential path.
- **Roles in JWT custom claims via an auth hook.** This avoids a table lookup in policies, but a role change only applies after a token refresh, and it needs extra project configuration.
- **A public bucket.** Simpler playback, but anyone with a link could watch.

The tradeoff is that file contents are only checked in the browser. The database checks declared sizes and stored MIME types, not codecs. Revisit this if uploads come from untrusted users, if the quota changes, or if lectures need per-course access.
