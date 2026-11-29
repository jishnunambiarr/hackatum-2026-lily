# Show instructors what learners asked Lily to explain

**Implemented for review.** [Storage decision](../decisions/005-question-insights-in-supabase.md).

An instructor opens **Question insights** for a library lecture and sees which concepts learners asked Lily to explain, ranked by how many learners asked, and when in the video the questions came up. Learners decide per lecture opening whether their questions count.

## Data contract

- **Opt-in.** A second checkbox appears only for library lectures and starts unchecked on every opening. Only then does the browser add `insights: true`, `lectureId`, `sessionId` and `atSec` (the paused `video.currentTime`) to `/teach`. Local videos never contribute.
- **Anonymous session.** `sessionId` is a random UUID created when a lecture is opened. It counts distinct learners and is never linked to a person.
- **Topic.** The model returns a short `topic` with each plan. The gateway strips it before validation, falls back to the first drawn concept, and keeps it on the server. A missing or malformed topic never rejects a lesson. The browser response is unchanged.
- **One row per explained question.** Whichever gateway answers writes to the Supabase table `lecture_questions` after replying, only for HTTP 200 answers and opted-in learners. The local Node gateway also requires the lecture id to exist in its library and uses `SUPABASE_SECRET_KEY`. The `teach` Edge Function cannot see the local library, accepts any well-formed lecture id and uses its injected `SUPABASE_SERVICE_ROLE_KEY` in the background (`EdgeRuntime.waitUntil`). Rows hold the lecture id, session id, position, topic, question tag, follow-up flag and time. Question text, frames, boards and model output are not stored. A Supabase failure is logged and never affects the learner.
- **Question tag.** The model also returns `question_tag`, a neutral 3–10 word summary of what the learner wanted to know, such as "Why relaxation can lower a distance". It is stripped and stored like the topic, never contains the learner's wording, and the dashboard shows the three most common tags under each visible concept.
- **Follow-ups.** A question with non-empty dialogue history is a follow-up on the same frame. It counts as a question and is reported as depth.

## Aggregation and privacy

- `GET /lectures/:id/insights` returns aggregates only. Topics are grouped case- and whitespace-insensitively and ranked by distinct learners, then questions.
- Concepts, timeline buckets and the whole lecture are withheld when fewer than `LILY_INSIGHTS_MIN_LEARNERS` learners (default 3) contributed. Set it to 1 only for a local demo.
- The table has row-level security with no policies. Only the server's secret key can read or write it. The browser never talks to Supabase.
- Like the library, the dashboard has no instructor login yet. Add authentication and a retention job before a hosted deployment.

## Acceptance evidence

| Action | Expected result | Reproduce |
| --- | --- | --- |
| Ask without the second checkbox, or about a local video | Nothing is recorded | Server insights test and browser opt-in test |
| Ask with the checkbox on a library lecture | One row without question text after the reply | Server insights test |
| Model omits the topic | Lesson still plays, first concept is the topic | Gateway test |
| Open insights with too few learners | Counts are withheld | Insights unit tests |
| Open insights for a busy lecture | Ranked concepts, hidden-group note, timeline with table view | Browser dashboard test |
| Supabase not configured | Studio works; dashboard explains the setup | Server insights test |
