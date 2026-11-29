# Implementation plan

**Very high priority: the core lecture tutor.** Ingest a lecture with its slides, answer with synced context and citations, cache common answers. Shapes are in [contracts](contracts.md), design in [ingestion](ingestion.md).

## Step 0, everyone waits only for this

1. Merge #26 (it has conflicts), since it changes `tutor.js` and `teach.mjs`.
2. C applies the K6 and K8 migration.

## Priority order

| Rank | Deliverable | Track | Works alone using |
| --- | --- | --- | --- |
| 1 | Tables, bucket and cache function applied | C | K6, K8 |
| 2 | Uploaded VTT parsed into `lecture_cues` | A | A sample VTT |
| 3 | Time intent, context packet and citations in `teach` | B | K6 fixtures |
| 4 | Client sends `context.atSec`; shows clickable citations | D | K2 fixture |
| 5 | Answer cache lookup and store | C | K8 |
| 6 | Professor adds a course and slides with the video | A | K6 |
| 7 | Sync engine: frames to slides into `lecture_segments` | A | The demo video and PDF |
| 8 | Segment summaries and outline | B | K6 fixtures |
| 9 | Transcript panel and suggested questions | D | K6 fixtures |
| 10 | Transcript generation for videos without VTT | A | One short video |

Ranks 1–5 give a working "what happened in the past 5 minutes?" with citations and caching. 6–8 add slide awareness.

## Tracks and file ownership

| Track | Owns | Done when |
| --- | --- | --- |
| **A. Ingestion** | `worker/web/ingest/**`, `react/Management.jsx`, `data/lectures.js` | An upload creates cues and, with slides, segments |
| **B. Context** | `functions/_shared/context.mjs`, `teach.mjs`, `teaching-schema.mjs` | A recap cites only real moments inside the window |
| **C. Data and cache** | `supabase/migrations/**`, `functions/_shared/cache.mjs`, `functions/teach/handler.mjs` | The second identical question returns instantly |
| **D. Student experience** | `react/Chat.jsx`, `react/tutor.js`, `react/App.jsx`, `react/Transcript.jsx` | A citation click seeks the video, and a cached answer can be explained again |

B and C meet at two functions: `buildContext(db, input)` returns K7, and C's handler calls it before `teach(input, env, fetch, signal, context)`.

## Checkpoints

Merge in the order C, B, A, D. Test the full recap on the hosted site as soon as rank 5 lands, then freeze whatever is not working before the rehearsal. Deploy migrations, then functions, then web.

## Low priority, only after ranks 1–8

Assignment sheets and Study or Exam modes, submissions and the AI usage log (K4), learner profile chart, course subscriptions, concept graph, new player controls, provider switch.

## If blocked

| Problem | Do this |
| --- | --- |
| Sync scores are poor | Enter segment times by hand for the demo lecture |
| No transcript | Upload a prepared VTT |
| Cache returns wrong answers | Raise the threshold to 0.8 or require an exact key |
| Slide images too large | Send slide text only |
