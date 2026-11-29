# Lily Lecture Studio

Lily is a browser-based tutor for recorded university lectures. An instructor adds a video to the studio library. A learner opens it, asks about a moment, and sees Lily circle or underline the relevant part of the paused frame. When the explanation needs its own diagram, Lily opens a whiteboard and builds it alongside the narration.

## Run locally

Use Node.js 22.9 or newer. Copy [.env.example](.env.example) to `.env` at the repository root and set `OPENAI_API_KEY` to your own OpenAI API key. Set `LILY_MODEL_ID` if you use a different vision-capable chat completions model with JSON output support. Restart the server after changing the file.

```sh
npm start
```

Open [the local studio](http://127.0.0.1:8787/). You can upload and play lectures before configuring a key. Only asking Lily calls the provider.

1. Expand **Instructor upload** and choose an MP4 or WebM video (up to 512 MiB). Open it from **Lecture library**. **Open local video** also lets a learner watch a private file without saving it to the library.
2. Pause on a slide, enter a question, review the sharing checkbox, and click **Ask Lily**. Asking during playback pauses the video at the submitted frame.
3. Watch the annotation or open the whiteboard. Read the captions, use **Next step** to advance manually, or listen where browser speech is available. Click **Stop explanation** to interrupt and ask a follow-up on the same frame.
4. Answer the understanding check, then **Resume lecture**. Playing, seeking or changing videos clears the tutoring context.

The demo binds to loopback. Uploaded lectures persist in the ignored `.lily-library/` directory on that computer. All local studio users share that library. A hosted university deployment would need instructor authentication, access-controlled media storage and a retention policy. Keep real course media and API keys out of Git. Each teammate can use their own key. For an authorized group credential, use the team's password manager.

The server sends OpenAI a single JPEG of the video, the question, the current diagram and up to six dialogue entries when the learner asks. The tutor keeps conversation state in page memory. The library stores uploaded videos independently of the tutor. No desktop recording permission is needed.

## Verify and contribute

```sh
npm ci
npm test
npx playwright install chromium
npm run test:browser
```

Automated tests use a synthetic video and a fixture teaching plan. See the [contribution workflow](CONTRIBUTING.md), [feature spec](docs/specs/live-whiteboard-drawing.md), [architecture decision](docs/decisions/003-live-drawing-playback.md) and [upstream attribution](LILY_CHANGES.md).
