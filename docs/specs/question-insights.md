# Show professors what learners asked Lily to explain

**Implemented for review.** Closes the dashboard half of [#5](https://github.com/jishnunambiarr/hackatum-2026-lily/issues/5). Recording questions and generating tags is [#11](https://github.com/jishnunambiarr/hackatum-2026-lily/issues/11). [Decision](../decisions/010-question-insights-dashboard.md) · builds on [roles and lecture uploads](roles-and-lecture-uploads.md).

A professor opens **Professor uploads → Your lectures → Insights** for one of their lectures. The dashboard pulls that lecture's rows from Supabase and shows which concepts learners asked about, ranked by how many learners asked, the most common question tags under each concept, and when in the video the questions came up.

## Scope

This slice owns the dashboard and the table it reads. It does not record questions. Whoever implements #11 fills the table from the `teach` Edge Function with the service role.

## Table contract: `lecture_questions`

[Migration](../../supabase/migrations/20261129130000_question_insights.sql). One row per explained question a learner chose to share.

| Column | Meaning |
| --- | --- |
| `lecture_id` | `lectures.id`. Unknown lectures are rejected; deleting a lecture deletes its rows. The studio deletes the lecture row only after both Storage removals succeed, so if a file removal fails the questions stay until the delete is retried |
| `learner_key` | Stable pseudonym for one learner in this lecture: hex `HMAC-SHA256(LILY_LEARNER_KEY_SECRET, user_id + ":" + lecture_id)`, 64 characters, with lowercase ids. Computed only by the backend with [`createLearnerKeys`](../../supabase/functions/_shared/learner-key.mjs), never sent to the browser that asks, and not linkable across lectures. Reopening a lecture keeps the same key, so the threshold counts people. Rotating the secret gives every learner a new key, so rotate it only if it may have leaked |
| `at_sec` | Playback position of the paused frame, 0–86400 s |
| `topic` | LLM concept label, 1–60 characters, or null |
| `question_tag` | LLM summary of what was asked, 1–80 characters, or null. Never the learner's wording |
| `follow_up` | A further question on the same paused frame |

No account, question text, frame or answer is stored. Browsers cannot insert, update or delete rows. Signed-in lecture owners and admins can select the rows of their lectures; everyone else gets none.

## Dashboard behavior

- Pulls the lecture's rows page by page (1,000 per request) and summarizes them in the browser ([summary module](../../worker/web/insights-summary.mjs)).
- Groups topics and tags case-, space- and trailing-punctuation-insensitively. Ranks concepts by distinct learners, then questions, so one persistent learner cannot dominate.
- Hides concepts, timeline moments and the whole lecture when fewer than 3 distinct learners contributed. A hidden moment looks exactly like an empty one; only a note says that some moments are hidden. This is display-level suppression: the owner's browser receives the rows. Move aggregation into a database function if raw rows must never leave Postgres.
- Students and signed-out visitors cannot open the view. Another professor sees no data.

## Acceptance evidence

| Action | Expected result | Reproduce |
| --- | --- | --- |
| Owner opens Insights for a lecture with ≥3 learners | Ranked concepts with counts, typical time and tag chips; timeline with table view | `tests/browser/insights.spec.mjs` |
| Concept or moment with fewer than 3 learners | Hidden, with a note | Browser test and `tests/insights.test.mjs` |
| Another professor, student or signed-out visitor | No rows, or the view does not open | Browser test and `supabase/tests/database/question_insights.test.sql` |
| Write from a browser, unknown lecture, tag over 80 characters, lecture deleted | Rejected, rejected, rejected, rows deleted | Database test |

Run the database tests with `supabase start` then `supabase test db`.

## Visualizations

[Decision 011](../decisions/011-insights-visualizations.md) · [migration](../../supabase/migrations/20261129140000_insights_visualizations.sql). Every view keeps the three-learner threshold the same way the timeline does: a cell, period, lecture or comparison with fewer than three learners looks exactly like one with none, and only an aggregate note says that something is hidden. A share of viewers is shown only beside a count that is itself shown.

| View | What it shows | Why |
| --- | --- | --- |
| Video and timeline | The lecture plays above the question timeline. Hovering or focusing a column previews that frame and its top tags; clicking plays from there. A playhead follows playback | See the slide that confused learners instead of searching for it |
| Share of viewers | With watch spans, column heights are the share of learners still watching who asked, with a line showing how many are still watching. A toggle switches back to raw counts | A quiet end of a lecture is not mistaken for a clear one |
| Explanations that didn't land | Scatter of learners who asked against the share who asked again about the same frame. Concepts where at least a third of learners, and at least two, asked again are flagged in the list too | Separates hard topics from explanations that need rework |
| Concepts across the lecture | Heatmap of concepts by at most eight video-time columns; clicking a cell plays from there | One column points at a slide; a full row is a thread through the lecture |
| Questions over time | Learners asking per day, week or month, a sparkline per concept, and dashed markers for logged changes | Shows whether confusion fades or a change helped |
| Changes you made | Professors log a change with an optional video time. Each change compares learners asking (or the share of viewers) within two minutes of that time, in the 14 days before and since | Answers "did my fix work?" |
| New since your last visit | Questions and concepts added since this browser last opened the lecture's insights | Brings professors back to what changed |
| Course overview | `#course`: lectures ranked by share of viewers who asked, then questions per learner, and concepts that at least three learners asked about in two or more lectures | Recurring concepts point at missing background |

### Table contract: `lecture_watch_spans`

One row per continuous stretch of playback by one learner, written by the tutoring backend (#11) with the service role. `learner_key` is the same HMAC pseudonym as in `lecture_questions`, so viewers and askers are counted alike; `start_sec` < `end_sec`, both 0–86400 s. Owners and admins read; browsers cannot write.

### Table contract: `lecture_changes`

`changed_at` (default now), optional `at_sec`, `note` of 1–120 characters. Owners and admins of the lecture read, insert and delete. No updates.

### Column: `lecture_questions.category`

[Migration](../../supabase/migrations/20261129145000_cache_recording.sql) (#31). What kind of help was asked for: `explanation`, `why`, `how_to`, `example`, `definition`, `prerequisite`, `notation` or `other`, from the same model call as the topic. Null for rows recorded before categories existed. The same migration adds the answer cache (contract K8) and lets the service role insert questions and watch spans.

## Demo data

[`supabase/seed-demo.sql`](../../supabase/seed-demo.sql) fills one lecture with 30 clearly synthetic students: questions clustered at a few moments with categories, follow-ups that flag one explanation, a logged change, and watch spans that drop off after the hardest part. Two moments have only two learners each, so the dashboard hides them and shows the note. Set `lily.demo_owner` to a professor's email (and optionally `lily.demo_lecture` to one of their lectures) before running it. Running it again replaces only the demo rows.

## Producers

Stage 3 of #31. Each is a standalone module; the `teach` handler and the player wire them in later (stage 4).

| Module | What it writes | Rules |
| --- | --- | --- |
| [`record.mjs`](../../supabase/functions/_shared/record.mjs) `recordQuestion(env, { userId, lectureId, atSec, question, followUp })` | One `lecture_questions` row | A separate small model call (`LILY_INSIGHTS_MODEL_ID`) labels `topic`, `question_tag` and `category`. Labels that are too long, unknown or repeat the student's words are stored as null; a failed call still records the moment. The question itself and the account are never stored or logged. Never throws |
| [`events`](../../supabase/functions/events/handler.mjs) function and [`collect.js`](../../worker/web/collect.js) `collectWatch(video, { lectureId, target })` | `lecture_watch_spans` rows | The collector sends event v1 `watch_span` batches every 30 s, when the page is hidden and on stop, retrying after server errors. The function verifies the session, checks with the caller's token that they can open the lecture, drops spans under a second, and derives the learner key itself |
| [`cache.mjs`](../../supabase/functions/_shared/cache.mjs) `lookupAnswer(db, key)`, `storeAnswer(db, key, value)` | `answer_cache` rows (K8) | Only for a first explanation of a lecture moment: no history, selection, whiteboard or `fresh`. Scope `seg:<n>` or `win:<atSec rounded down to 30>`, `content_version` 1. Concurrent stores keep the first answer; a lookup counts the hit. Failures are misses |

All three use the minimal PostgREST client in [`db.mjs`](../../supabase/functions/_shared/db.mjs), and nothing is recorded without `LILY_LEARNER_KEY_SECRET` and the service role key.

## Wiring (stage 4)

[`teach/lecture-insights.mjs`](../../supabase/functions/teach/lecture-insights.mjs) runs around every teach request that names a lecture with `context: { kind: "lecture", id, atSec }`:

1. With the caller's token it reads the lecture, so row-level security decides access. A lecture they cannot open, a non-UUID id, a missing `atSec` or a request without consent is taught as before, with nothing looked up or recorded.
2. A cacheable request (no history, selection, whiteboard or `fresh`) that sends `acceptCached: true` is answered from the cache when a similar question was answered in the same scope: `{ cached: true, mode: "explain", answer, citations }`, with no teaching model call. Clients that do not send it always get a teaching plan, because today's chat cannot show a text answer.
3. After a successful answer, and on every cache hit, the question is recorded after the response (`EdgeRuntime.waitUntil`). A follow-up is a request with history. A new cacheable answer is stored for the next student.

`createTeachHandler(env, fetch, { buildContext })` uses the lecture context builder when it is passed: Lily gets the context, and the cache scope becomes `seg:<segmentSeq>` instead of the 30-second window.

### Handoffs to ingestion

| Step | Who | What to add |
| --- | --- | --- |
| 4.2 | Player | `const stop = collectWatch(video, { lectureId, target: { url: supabaseUrl + "/functions/v1/events", headers: () => ({ apikey, authorization: "Bearer " + accessToken }) } })` when a lecture loads, and `stop()` when it unloads |
| 4.3 | `teach/handler.mjs` merge with the context builder | Pass the builder into the stage 4 flow: `const context = await (options.buildContext ?? buildContext)(input, …)` |
| 4.4 | Chat and `tutor.js` | Send `acceptCached: true`, show `{ cached: true, answer, citations }` as a text answer with its citation chips, and an **Explain again** button that asks again with `fresh: true` |
