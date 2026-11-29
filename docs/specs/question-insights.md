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
