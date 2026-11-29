# Normalize questions by playback and let professors log changes

**Proposed.** [Feature spec](../specs/question-insights.md#visualizations) · builds on [decision 006](006-question-insights-dashboard.md).

Raw question counts mislead: fewer learners reach the end of a lecture, so its bars shrink even when it is just as confusing. The dashboard therefore reads a second table, `lecture_watch_spans`, with one row per stretch of playback by one learner, keyed by the same `learner_key` as questions. It turns counts into the share of learners still watching who asked. Like `lecture_questions`, it is written only by the tutoring backend (#11) with the service role. Until spans arrive, the dashboard shows raw counts and says so.

To answer "did my fix work?", professors log changes in `lecture_changes`. It is the first insights table browsers write to. Owners and admins may insert and delete their lectures' changes, and nobody may update them. The before/after comparison runs in the browser over rows the owner can already read.

Every new view follows the rule from #13 for the timeline: anything with fewer than three learners looks exactly like nothing at all, and only an aggregate note says that something is hidden. A share of viewers appears only beside a count that is itself shown, because 1 of 5 viewers reveals the same thing as a count of 1, and a 0% beside a blank would tell the two apart. The course overview counts a concept in a lecture only when enough learners asked about it there.

Last visits are kept in the browser's localStorage, not the database. "New since your last visit" is therefore per browser, which avoids storing professor activity.
