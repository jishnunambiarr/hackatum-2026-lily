# Lily Lecture Studio

Lily is a browser-based tutor for recorded university lectures. An instructor adds a video to the studio library. A learner opens it, asks about a moment, and sees Lily circle or underline the relevant part of the paused frame. When the explanation needs its own diagram, Lily opens a whiteboard and builds it alongside the narration.

## Run locally

Use Node.js 22.9 or newer and run `npm ci`. Copy [.env.example](.env.example) to `.env` at the repository root and set `OPENAI_API_KEY` to your own OpenAI API key. Set `LILY_MODEL_ID` if you use a different vision-capable chat completions model with JSON output support. Restart the server after changing the file.

```sh
npm start
```

Open [the local studio](http://127.0.0.1:8787/). You can upload and play lectures before configuring a key. Only asking Lily calls the provider. The studio uses the local gateway by default.

1. Expand **Instructor upload** and choose an MP4 or WebM video (up to 512 MiB). Open it from **Lecture library**. **Open local video** also lets a learner watch a private file without saving it to the library.
2. Pause on a slide, enter a question, review the sharing checkbox, and click **Ask Lily**. Asking during playback pauses the video at the submitted frame.
3. Watch the annotation or open the whiteboard. Read the captions, use **Next step** to advance manually, or listen where browser speech is available. Click **Stop explanation** to interrupt and ask a follow-up on the same frame.
4. Answer the understanding check, then **Resume lecture**. Playing, seeking or changing videos clears the tutoring context.

The demo binds to loopback. Uploaded lectures persist in the ignored `.lily-library/` directory on that computer. All local studio users share that library. A hosted university deployment would need instructor authentication, access-controlled media storage and a retention policy. Keep real course media and API keys out of Git. Each teammate can use their own key. For an authorized group credential, use the team's password manager.

The server sends OpenAI a single JPEG of the video, the question, the current diagram and up to six dialogue entries when the learner asks. The tutor keeps conversation state in page memory. Only learners who opt in to question insights have an anonymous summary of each question stored (see below). The library stores uploaded videos independently of the tutor. No desktop recording permission is needed.

## Question insights

Instructors can see which concepts learners asked Lily to explain in a library lecture, and when. Open a library lecture and follow **Question insights**. Learners opt in per lecture with a second checkbox. Lily then stores the concept label, a short neutral tag of what was asked (for example "Why relaxation can lower a distance"), video time, follow-up flag and a random session id in Supabase, without names, question text or frames. Concepts and moments with fewer than three learners are hidden.

To enable it, apply [the migration](supabase/migrations/20261129120000_lecture_questions.sql) to your Supabase project, then set `SUPABASE_SECRET_KEY` (the secret or service role key, never the publishable key) in `.env` for the dashboard. `SUPABASE_URL` defaults to `NEXT_PUBLIC_SUPABASE_URL`. The `teach` Edge Function records questions with its built-in service role key. Without them the studio works as before and the dashboard explains the setup. See the [spec](docs/specs/question-insights.md).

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

The hosted website plays local videos chosen in the browser. Shared lecture uploads still run in the local Node studio while the team works on hosted media storage. A build without Supabase variables can play a video and displays a tutoring setup message.

## Verify and contribute

```sh
npm ci
npm test
npx playwright install chromium
npm run test:browser
```

Automated tests use a synthetic video and a fixture teaching plan. See the [contribution workflow](CONTRIBUTING.md), [feature spec](docs/specs/live-whiteboard-drawing.md), [architecture decision](docs/decisions/003-live-drawing-playback.md) and [upstream attribution](LILY_CHANGES.md).
