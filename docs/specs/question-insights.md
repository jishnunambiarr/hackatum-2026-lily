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
| `learner_key` | Stable pseudonym for one learner in this lecture: hex `HMAC-SHA256(server secret, user_id + ":" + lecture_id)`, 64 characters. Computed by the backend, never sent to the browser that asks, and not linkable across lectures. Reopening a lecture keeps the same key, so the threshold counts people |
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
| Headline | The hardest moment (highest share of viewers who asked, or most learners without watch data) with its main category, and the largest viewing drop-off. Each has a play button on a recorded lecture | A professor can see where learners struggled or stopped watching (#31) |
| Kinds of question | Learners and questions per category, as buttons that filter the question views to one category. Totals and leaving keep counting everything | Separates "why" confusion from missing definitions or notation |
| Category on each moment | A timeline moment, its preview and its table row show the category most of its learners asked, only when at least three of them did | Tells what kind of help a hotspot needs |
| Where students left | Up to three moments when the most learners were last seen watching, excluding the final observed moment. Shows the primary question category for each moment when enough learners contributed | Finds where the lecture lost viewers |
| Questions asked most | Generated question summaries ranked by learners, with their typical moment and category. Follow-ups are not counted | The concrete questions to answer in the next lecture |
| Course overview | `#course`: lectures ranked by share of viewers who asked, then questions per learner, and concepts that at least three learners asked about in two or more lectures | Recurring concepts point at missing background |

### Table contract: `lecture_watch_spans`

One row per continuous stretch of playback by one learner, written by the tutoring backend (#11) with the service role. `learner_key` is the same HMAC pseudonym as in `lecture_questions`, so viewers and askers are counted alike; `start_sec` < `end_sec`, both 0–86400 s. Owners and admins read; browsers cannot write.

### Table contract: `lecture_changes`

`changed_at` (default now), optional `at_sec`, `note` of 1–120 characters. Owners and admins of the lecture read, insert and delete. No updates.


### Sample dashboard

A signed-in professor or admin can select the **Sample analytics** icon in **Professor uploads** to explore a synthetic class. The view is labeled **Sample data**. Filtering by question type and previewing a timeline moment only use the bundled fixture. Opening the sample does not read or write student activity. Uploaded lectures retain their existing analytics views.
