# Store question insights in Supabase

**Proposed.** [Feature spec](../specs/question-insights.md).

Instructors want to know which parts of a lecture learners needed explained. The studio previously kept tutoring state only in page memory. The team is setting up Supabase in parallel, so the studio server writes anonymous, opt-in question events there through Supabase's REST API with plain `fetch`. The project keeps zero runtime dependencies, and the secret key stays in the server next to the OpenAI key.

Aggregation runs in Node on each dashboard request. It is easy to test and fast enough for lecture-sized data. Move it into a Postgres function or view if a lecture exceeds tens of thousands of questions.

Lecture ids come from the local library, so the table has no foreign key. When media moves into Supabase Storage, add the lecture table and a foreign key, and keep the ids stable so recorded insights stay attached. Revisit the minimum learner threshold, retention period and instructor access with the university's data protection officer before real courses use it.
