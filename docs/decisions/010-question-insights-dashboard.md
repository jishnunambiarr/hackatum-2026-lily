# Pull question insights into a browser dashboard

**Proposed.** [Feature spec](../specs/question-insights.md) · builds on [the Supabase lecture library](005-supabase-lecture-library.md).

Professors want to see which parts of a lecture learners needed explained. Lectures and roles live in Supabase, so the dashboard is a view in the existing studio that pulls rows with the professor's session. Row-level security returns rows only for lectures the viewer owns, or for any lecture to an admin. The browser aggregates and hides groups smaller than three learners.

The dashboard team owns the table definition so the read contract is in code. Recording rows and generating the LLM topic and question tag belong to the tutoring backend (#11), which writes with the service role.

A database function returning only suppressed aggregates would keep individual rows out of the browser. It moves logic into SQL and adds an RPC to maintain. Revisit it if rows must never reach the owner's browser, or if a lecture grows past tens of thousands of questions.

The three-learner threshold only protects people if a row identifies a person, not a lecture opening. A random id per opening would let one student who reopens a lecture three times count as three learners. Rows therefore carry `learner_key`, a stable pseudonym the backend derives as an HMAC of the user and lecture ids with a server secret. It never reaches the browser that asks, and it cannot be linked across lectures or reversed to an account without the secret. Hidden timeline moments are drawn exactly like empty ones, so their position does not reveal that one or two learners asked then.
