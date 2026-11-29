# Lily Lecture Studio

Lily is a browser-based tutor for recorded university lectures. An instructor adds a video to the studio library. A learner opens it, asks about a moment, and sees Lily circle or underline the relevant part of the paused frame. When the explanation needs its own diagram, Lily opens a whiteboard and builds it alongside the narration.

Where the product is heading: [product spec](docs/specs/product-spec.md), [pages blueprint](docs/specs/pages.md) and [architecture](docs/architecture.md), both drafts under discussion.

## Run locally

Use Node.js 22.12 or newer and run `npm ci`. Copy [.env.example](.env.example) to `.env` at the repository root and set `OPENAI_API_KEY` to your own OpenAI API key. Set `LILY_MODEL_ID` if you use a different vision-capable chat completions model with JSON output support. Restart the server after changing the file.

```sh
npm start
```

Open [the local studio](http://127.0.0.1:8787/). You can browse the demo catalog and play already-published local lectures before configuring a key. Only asking Lily calls the provider. The studio uses the local gateway by default.

1. Browse **Recent lectures**, filter by semester or course, or search. Open a published recording to play it. Cards marked **Demo** show sample course entries and signal when a recording is unavailable.
2. Open Lily’s chat, type or dictate a question, then send it. On your first question about the recording, review the sharing prompt. Lily pauses playback at the frame she uses to answer.
3. Watch Lily annotate the slide or open the whiteboard in chat. Read each caption, choose **Next step**, or listen to the narration. Use **Stop response** to interrupt or ask a follow-up on the same frame.
4. Answer the understanding check and resume with the player controls. Playing, seeking or changing videos clears the tutoring context.

The demo binds to loopback. Uploaded lectures persist in the ignored `.lily-library/` directory on that computer. All local studio users share that library. A hosted university deployment would need instructor authentication, access-controlled media storage and a retention policy. Keep real course media and API keys out of Git. Each teammate can use their own key. For an authorized group credential, use the team's password manager.

The server sends OpenAI a single JPEG of the video, the question, the current diagram and up to six dialogue entries when the learner asks. The tutor keeps conversation state in page memory. The library stores uploaded videos independently of the tutor. No desktop recording permission is needed.

Lily's bottom-corner icon opens a minimal chat. **Cmd/Ctrl+K** starts or finishes voice dictation; **Esc** cancels recording or closes chat. Finishing puts an editable transcript in the composer. The first lecture question asks permission to share the frame and conversation with OpenAI and Lily’s narration with ElevenLabs when voice is configured. Each step appears as a chat caption alongside its drawing. Browser speech recognition may process audio through its speech service and is not supported everywhere. Typing remains available.

## Supabase sign-in and tutoring

The browser studio can use Supabase Auth and an authenticated `teach` Edge Function. Keep the Node server for the website and local lecture library. To set up this mode:

1. Enable the email/password provider and disable public signups in the Supabase project. Add or invite a test user in **Authentication → Users**.
2. Set `OPENAI_API_KEY` in the project’s **Edge Function Secrets**. Set `LILY_MODEL_ID` there if you need a different model.
3. Deploy from the repository root with an authenticated Supabase CLI:

   ```sh
   supabase functions deploy teach --project-ref YOUR_PROJECT_REF --use-api
   ```

4. In your ignored `.env.local` file, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the project’s Connect dialog. Run `npm start`, sign in with the test account and ask a question about a synthetic or team-owned lecture.

The two `NEXT_PUBLIC_` variables are browser configuration. Keep the database password, service-role key and OpenAI key in their respective secret stores. The function verifies the session with Supabase Auth and requires consent before forwarding a frame to OpenAI. Sign-out clears tutoring state. The original loopback demo uses `.env` when both Supabase variables are unset. The [feature spec](docs/specs/supabase-tutoring.md) includes a test and review checklist.

## Deploy the website on Vercel

Connect the GitHub repository and use its root as the project root. The [Vercel config](vercel.json) builds the website with `npm run build` and publishes `dist/`. For hosted tutoring, set `NEXT_PUBLIC_SUPABASE_URL` to your project's `https://<project-ref>.supabase.co` URL and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to its publishable key in Vercel's Production and Preview environments, then redeploy. Set up the `teach` function and test account in Supabase as above. Keep the OpenAI key in the Edge Function secrets.

With Supabase configured, the hosted website serves the role-based lecture library below from Supabase Storage. A hosted build without Supabase variables displays the demo catalog.

### Roles and the professor library

Professors and admins can open **Insights** for a lecture under **Your lectures**. It shows which concepts learners asked Lily to explain, the most common question tags and when in the video questions came up, hiding anything fewer than three learners asked. Apply `supabase/migrations/20261129130000_question_insights.sql` after the roles migration. The table is filled by the tutoring backend (#11). The view plays the lecture under a clickable question timeline, flags concepts whose explanation did not land, maps concepts across the lecture, tracks questions over time against changes the professor logs, and links to a **Course overview** across all their lectures. Apply `supabase/migrations/20261129140000_insights_visualizations.sql` after it. Apply `supabase/migrations/20261129145000_cache_recording.sql` after that for the answer cache and question categories. To try the dashboard before real questions arrive, load synthetic students with `supabase/seed-demo.sql` (instructions at its top). See the [spec](docs/specs/question-insights.md).

With Supabase configured, each user is a student, professor or admin. Professors upload lectures (MP4 or WebM up to 50 MB, with an optional `.vtt` or `.srt` transcript) to a private Storage bucket from **Professor uploads**. Students watch them with captions. Admins change roles from **Users**. Apply the migration and add admin emails as described in the [deployment notes](docs/deploy-supabase-roles.md). The [feature spec](docs/specs/roles-and-lecture-uploads.md) lists the limits and how each one is enforced.
The hosted website serves the student catalog and dedicated lecture pages. The bundled catalog uses clearly labeled demo data and original SVG slide illustrations; no real lectures are included. The student UI has no upload or local-file controls. Role-based professor/admin publishing and private hosted media from main remain available after sign-in. The existing local upload API remains unchanged and is not a production authorization boundary. Account sign-in is under **Account**.

`worker/web/catalog.json` contains course, semester, title, recorded date, duration, description, poster and demo status. Future published entries can supply a same-origin `source` path with `demo: false`; demo entries always disable playback and tutoring. Existing local `/lectures` records augment the catalog without invented course metadata. See the [student library spec](docs/specs/student-lecture-library.md) for navigation, integration boundaries and review evidence.

## Configure question insights

The insights dashboard counts learners by `learner_key`, a pseudonym the backend derives from the signed-in user and the lecture. In **Edge Functions → Secrets**, add `LILY_LEARNER_KEY_SECRET` with at least 32 random characters, for example from `openssl rand -hex 32`. Keep it out of the browser and Vercel, and don't change it: a new secret gives every learner a new key. Without it, nothing that needs a learner key is recorded. See the [insights spec](docs/specs/question-insights.md).

Data reaches the dashboard through three server modules: `functions/_shared/record.mjs` records each lecture question with a topic, a neutral summary and a category from a small separate model call (`LILY_INSIGHTS_MODEL_ID`, default `gpt-5.4-mini`), the `events` function stores the spans `worker/web/collect.js` measures in the player, and `functions/_shared/cache.mjs` answers repeated questions from the answer cache. They write with the service role key Supabase gives every Edge Function. Deploy the collector endpoint with `supabase functions deploy events --project-ref YOUR_PROJECT_REF --use-api`.

## Configure Lily’s voice

In the Supabase project, open **Edge Functions → Secrets** and add `ELEVENLABS_API_KEY` with a key that can use text-to-speech. Lily uses **Talia – Warm Soft Guide** by default. Set `ELEVENLABS_VOICE_ID` to another voice ID if you want to change it. Deploy the updated `teach` function from the repository root.

```sh
supabase functions deploy teach --project-ref YOUR_PROJECT_REF --use-api
```

The hosted website needs the matching browser update. ElevenLabs receives one validated narration step at a time. Lily uses browser speech if the key is absent. A voice request or playback error leaves the caption and Next step available. See the [narration spec](docs/specs/elevenlabs-narration.md).

## Verify and contribute

```sh
npm ci
npm test
npx playwright install chromium
npm run test:browser
```

Automated tests use a synthetic video and a fixture teaching plan. See the [contribution workflow](CONTRIBUTING.md), [feature spec](docs/specs/live-whiteboard-drawing.md), [architecture decision](docs/decisions/003-live-drawing-playback.md) and [upstream attribution](LILY_CHANGES.md).

## Frontend development

The interface uses React, Vite, Radix Themes and Lucide icons. Components live in `worker/web/react/`, with API access in `worker/web/data/` and authentication in `worker/web/services/`. `npm start` builds the frontend before starting the local server; restart it after UI edits. Hosted builds publish `dist/` through Vercel. The existing canvas and narration helpers remain in use; tldraw is deferred. See the [interface spec](docs/specs/react-interface.md).
