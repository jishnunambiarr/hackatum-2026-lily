# Lily: the study platform where the tutor draws and explains anywhere

**Draft v0.4, open for discussion.** [Pages blueprint](pages.md) · [Architecture](../architecture.md) · [Architecture ticket](https://github.com/jishnunambiarr/hackatum-2026-lily/issues/21)

This is the product-level spec. The feature specs in this folder remain the record of what has shipped. Where this draft differs from them, they describe current behavior and this draft describes a proposal.

Status labels: **Built** (merged on `main`), **In progress** (open pull request, branch or ticket), **New**. Priorities: **P0** foundation, **P1** in the presented demo, **P2** next, **P3** later. _Assumption_ marks a proposal not yet confirmed.

## 0. Decisions so far

| # | Decision | Source |
| --- | --- | --- |
| D1 | Present an almost production-ready platform | Confirmed |
| D2 | The differentiator: Lily draws and explains at any point, on lectures, assignment sheets and other material | Confirmed |
| D3 | Lily keeps learning about each student, shown to them as a profile with a chart | Confirmed |
| D4 | Lily picks her mode from context: open explanation on lectures; Socratic study or exam mode on assignments and past exams | Confirmed |
| D5 | Professors see statistics such as where viewers left, the most asked questions, when they were asked and their categories | Confirmed. Identity handling to confirm, see Q1 |
| D6 | Free tiers only, preferring services with immediate self-serve access | Confirmed |
| D7 | Lily is the platform the student studies on, not a video library with extras | Confirmed |
| D8 | Using Lily on an assignment writes an AI usage log that goes with the submission. The professor sees it anonymously | Confirmed |
| D11 | Assignment grades are real: individual submissions are identified and graded. Class analytics are anonymised | Confirmed |
| D12 | The front end moves to React and Vite (#24) | Confirmed |
| D9 | Professors run several courses. Any student can subscribe to any course for now | Confirmed |
| D10 | A per-course concept graph, built from transcripts and assignments, shared by all students and grown with each new lecture | Confirmed as optional |

## Current priority

| Priority | Scope |
| --- | --- |
| **Very high** | The core lecture tutor: upload video with slides and course materials, transcripts, synced lecture context, drawn explanations, answer cache, professor insights. See [ingestion](../ingestion.md) and the [plan](../plan.md) |
| **Low** | Assignment modes, submissions and AI usage log, learner profile chart, course subscriptions, concept graph, new player controls |

Where phase or P labels below disagree with this table, this table wins.

## 1. Vision

Lily is the platform a student studies on: courses, lectures, sheets, exams, submissions and progress in one place, with a personal tutor present throughout. Wherever a student gets stuck, in a lecture, on a slide, on an assignment sheet or on a past exam, Lily draws on that exact spot and explains it, in the way that suits the moment and the student. She gets better at helping each student as they work with her, and shows professors where their teaching lands and where it doesn't.

The loop: **study → Lily observes → the student's profile updates → Lily adapts → patterns across students inform the professor.**

## 2. Users

| User | Wants to | Success looks like |
| --- | --- | --- |
| Student | Get unstuck, prepare for assignments and exams | Points at anything and gets a drawn explanation, sees their own progress |
| Professor | Publish with little effort and learn what confused people | Uploads once, gets a transcript, sees the moments and concepts worth fixing |
| Admin | Keep access correct | Manages roles and courses, handles data requests |

## 3. Principles

1. **Show, don't just tell.** Every explanation can draw on what the student is looking at.
2. **Grounded.** Answers cite a timestamp or page, and Lily says when evidence is missing.
3. **Teach graded work, don't do it.** The server picks the mode for assignments and exams.
4. **The profile belongs to the student.** They can see why it says something, correct it, reset it and switch it off.
5. **Analytics never say who.** Professors grade named submissions. Statistics are cohort totals, and AI usage logs appear only under random codes that cannot be matched to a graded submission.
6. **Free to run, replaceable.** Every external provider sits behind an adapter with a fallback.

## 4. Requirements

### 4.1 Draw and explain anywhere (DRW)

The core feature. A **surface** is anything Lily can look at and draw on: a paused video frame, a document page or the whiteboard.

| Id | Requirement | Pri | Status |
| --- | --- | --- | --- |
| DRW-1 | Explain a paused frame with marks, whiteboard, narration and a check question | P1 | Built |
| DRW-2 | The same on any page of slides, assignment sheets and past exams | P1 | New |
| DRW-3 | The student circles or boxes a region and asks about that spot | P1 | New |
| DRW-4 | Lily draws freehand paths, arrows, boxes, highlights, labels and formulas, step by step with narration | P1 | In progress (#7) |
| DRW-5 | Drawings stay aligned through resize, zoom, scroll and fullscreen | P1 | In progress (#7) |
| DRW-6 | A whiteboard panel for longer diagrams and worked examples that follow-ups extend | P1 | In progress (#7) |
| DRW-7 | The student can replay a past explanation with its drawing | P2 | New |
| DRW-8 | The student draws or writes an attempt on the surface and Lily responds to it | P2 | New |

### 4.2 Lily's modes (MOD)

| | Explain | Study (Socratic) | Exam |
| --- | --- | --- | --- |
| Default on | Lectures and slides | Assignment sheets | Past exams |
| Behavior | Goes into depth, draws full explanations, offers examples | Gives the basics of the topic, asks one question at a time, builds on the student's answer, hints in steps | Student attempts first. No hints until an attempt or an explicit give-up. Feedback afterwards |
| Final answer | Given | Not given for assignments | Explained after an attempt, on past exams only |
| Drawing | Complete | Partial: sets up the figure and leaves the key step to the student | Used in the review |

| Id | Requirement | Pri |
| --- | --- | --- |
| MOD-1 | The server selects the mode from the material type. The browser cannot request a more permissive one | P1 |
| MOD-2 | On past exams the student can switch between Exam and Study | P1 |
| MOD-3 | The current mode is visible, with one sentence on what it means | P1 |
| MOD-4 | A professor can change the default per material | P2 |
| MOD-5 | Asking about assignment content from a lecture applies the assignment's mode. _Assumption_ | P2 |
| MOD-6 | Each mode has fixed test conversations, including attempts to extract the solution | P1 |

A language model can be talked out of instructions. MOD-1 limits this with server-chosen prompts and output rules (MOD-6 measures it), and the product should not claim that solutions can never leak.

### 4.3 Learner profile (PRF)

"Continuously learning" means the student's profile updates from every interaction. No model is trained on student data.

| Id | Requirement | Pri |
| --- | --- | --- |
| PRF-1 | Per course, a list of concepts, extracted from materials and approved by the professor | P1 |
| PRF-2 | Each concept has a level (new, shaky, getting there, solid), a confidence and the evidence behind it | P1 |
| PRF-3 | Evidence: check-question answers, Study and Exam attempts, repeated questions, replayed sections, self-rating. Recent evidence counts more | P1 |
| PRF-4 | A **My learning** page: a chart of concept levels per course, change over time, and "why this level" | P1 |
| PRF-5 | Lily adapts depth, examples, pace and which prerequisite to revisit, and says when she does | P1 |
| PRF-6 | Preferences: pace, depth, visual or text emphasis, language, narration | P1 |
| PRF-7 | "Review next" suggestions before deadlines | P2 |
| PRF-8 | View, correct, reset, export, delete and switch off | P1 |

### 4.4 Professor statistics (STA)

| Id | Requirement | Pri | Status |
| --- | --- | --- | --- |
| STA-1 | Viewer retention curve per lecture and the points where most viewers left | P1 | New (#22 has watch-span storage) |
| STA-2 | Question hotspots on the video timeline and on document pages | P1 | Video dashboard built (#13, #22). Nothing records questions yet (#11) |
| STA-3 | Each question gets a category and concept. Proposed categories: explanation, why, how-to, example, definition, prerequisite, notation, other | P1 | In progress (#11) |
| STA-4 | Most asked questions as short generated summaries, never the student's wording | P1 | In progress (#11) |
| STA-5 | Click a moment or page to see it beside its numbers | P1 | Built for video (#22) |
| STA-6 | Anything from fewer than k students is hidden, computed in the database. k = 3 for the demo, 5 in production. _Assumption_ | P1 | In progress, filtered in the browser today |
| STA-7 | Course overview and before/after a change | P2 | Built (#22), needs recorded data |

### 4.5 Materials, courses and transcripts (CRS, MAT, TRN)

| Id | Requirement | Pri |
| --- | --- | --- |
| CRS-1 | A professor creates and runs several courses, such as AI 101, and orders each semester | P0 |
| CRS-2 | Any signed-in student can browse all courses, subscribe and unsubscribe. No codes or approval for now | P0 |
| CRS-3 | Subscribing adds the course to the student's home, deadlines and learning profile | P0 |
| MAT-1 | Upload PDF slides, assignment sheets and past exams, with type and release date | P1 |
| MAT-2 | Pages and text are extracted in the professor's browser, indexed for retrieval and cited by page | P1 |
| MAT-3 | Unreleased material is invisible to students and to Lily's answers for them | P1 |
| TRN-1 | One action generates a transcript for a lecture without one | P1 |
| TRN-2 | Visible progress per segment, resumable after an interruption, with retry | P1 |
| TRN-3 | Output is timestamped WebVTT. The professor reviews it before publishing | P1 |
| TRN-4 | English first, German next. _Assumption_ | P2 |

### 4.6 Video player (PLY)

| Id | Requirement | Pri |
| --- | --- | --- |
| PLY-1 | Custom controls: scrub, 10-second skip, speed, volume, captions, fullscreen with drawings aligned | P1 |
| PLY-2 | Transcript panel: follows playback, searchable, click to seek | P1 |
| PLY-3 | Resume where the student left off | P1 |
| PLY-4 | Chapters and markers for own questions | P2 |
| PLY-5 | "I'm lost here" button | P1 |
| PLY-6 | Recap of the last minutes with clickable citations (#23) | P1 |

### 4.7 Accounts and events (ACC, EVT)

| Id | Requirement | Pri | Status |
| --- | --- | --- | --- |
| ACC-1 | Sign-in, roles, onboarding | P0 | Built |
| ACC-2 | Every call checks role, course ownership or subscription, and release date | P0 | New |
| ACC-3 | An admin approves the professor role | P1 | New |
| EVT-1 | Record play, pause, seek, speed, watched ranges, leaving point, questions, answers | P1 | New |
| EVT-2 | Batched and versioned. Playback never waits on it. No free text | P1 | New |
| EVT-3 | Students are told what is collected, with separate choices for personalisation and professor statistics | P0 | New |

### 4.8 Assignments, submissions and the AI usage log (ASG)

| Id | Requirement | Pri |
| --- | --- | --- |
| ASG-1 | A professor publishes an assignment with a sheet, exercises, release and due dates | P1 |
| ASG-2 | A student keeps a draft and submits text or files before the deadline, and can resubmit until then | P1 |
| ASG-3 | Every Lily turn about an assignment is recorded **by the server** in that student's usage log | P1 |
| ASG-4 | The student sees the log live and sees exactly what will be attached before submitting. They cannot edit it | P1 |
| ASG-5 | Submitting freezes the log and attaches it to the submission | P1 |
| ASG-6 | The professor grades each submission with the student's name. The grading view does not show the usage log | P1 |
| ASG-10 | In a separate **AI usage** view the professor reads each log under a random code, with no name, files, grade or exact time. _Assumption: this keeps D8 and D11 both true_ | P1 |
| ASG-7 | The professor sees totals across the assignment: share of students who used Lily, help level and hardest exercises, with the threshold applied | P2 |
| ASG-8 | The professor returns a grade and feedback, and the student sees them | P1 |
| ASG-9 | Before first use, the student is told what is logged and what it is used for | P1 |

**What the log contains**

| Included | Left out |
| --- | --- |
| Exercise, time and number of turns | The student's wording |
| Mode and help level: basics, guiding question, hint, feedback on an attempt | Lily's full answers. _Assumption_ |
| Concept and question category, with a short generated summary | Preferences and learner profile |
| Whether an attempt came before the help | Activity on other items |
| A statement of coverage (below) | |

**Limits to state on the log itself**

- It records Lily only. It says nothing about other AI tools or help from people, so an empty log is not proof of unaided work.
- Questions about an assignment asked from a lecture are included only when Lily recognises them, which is imperfect.
- The log describes help received. It is not a verdict, and the platform computes no cheating score.
- Anonymity is limited: in a very small class a professor may guess whose log is whose from its content. Below the threshold k, individual logs are hidden.

### 4.9 Concept graph (GRF), optional

| Id | Requirement | Pri |
| --- | --- | --- |
| GRF-1 | One graph per course, built only from approved transcripts and released assignments | P3 |
| GRF-2 | Publishing a lecture adds its concepts and links to the existing graph, one lecture at a time through the semester | P3 |
| GRF-3 | Every concept and link points to its evidence: lecture and timestamp, or assignment and exercise | P3 |
| GRF-4 | All students of a course see the same graph | P3 |
| GRF-5 | When a student is confused, Lily names the lecture and moment to revisit, with a link | P2 |
| GRF-6 | The professor can rename, merge or remove concepts and links | P3 |
| GRF-7 | Content that is not yet released never appears | P3 |

GRF-5 matters most and needs only concepts with their evidence (PRF-1). The links and the map view can follow.

## 5. Production readiness (P1)

| Area | Requirement |
| --- | --- |
| Failure handling | Every provider has a timeout, a clear message and a fallback. Playback, documents and captions work with all AI providers down |
| Limits | Per-student daily limits keep the platform inside free quotas, with a visible "try again later" |
| Security | Keys server-side only, access enforced in the database, uploaded content treated as data |
| Privacy | Privacy page listing every processor, consent record, export and deletion |
| Accessibility | WCAG 2.1 AA, keyboard use, captions, reduced motion, 375 px width |
| Quality | CI on every change, drawing and mode fixtures, a device checklist on the demo machines |
| Operations | Error logging, usage counters, a documented deploy and rollback, a keep-awake plan |
| Demo data | A seeded course with clearly labelled synthetic students, so statistics are above threshold |

## 6. Free-tier plan

Checked on 29 November 2026 through web search. Several figures come from third-party pages, so confirm each in the provider's console.

| Need | Choice | Limit to design for | Fallback |
| --- | --- | --- | --- |
| Model with vision | Groq | Vision lineup changes often; the official page currently names `qwen/qwen3.8-27b`. Token limits are tight | OpenAI as an optional paid adapter, already integrated |
| Transcription | Groq Whisper | About 20 requests per minute and 8 audio hours per day; assume 25 MB per file | Whisper running in the browser |
| Voice | Browser speech | None | ElevenLabs free: about 10,000 credits a month, non-commercial with attribution |
| Embeddings | `gte-small` inside Supabase Edge Functions | English-focused model | Keyword search |
| Database, auth, files, functions | Supabase free | 500 MB database, 1 GB files, 5 GB egress, pauses after a week idle | None |
| Hosting | Vercel free | Meant for non-commercial use | Any static host |

Not chosen: the **Gemini API free tier**, because its terms require paid services for apps offered to users in the EEA, and **Mistral**, because reports on its current free access conflict.

Consequences:

- **1 GB of files** holds about 15–20 short lectures plus documents. Full-length lectures need paid storage.
- **Free quotas support a demo and a small pilot**, not a full course at exam time.
- Moving to Groq needs a quality check of drawings against today's OpenAI model **before** it becomes the default.

## 7. Proposed demo story

1. A professor creates AI 101, uploads two lectures and an assignment sheet, and generates transcripts.
2. A student subscribes, pauses a lecture, circles a term in a formula and asks. Lily draws and explains.
3. The student says they are still lost. Lily points to the earlier lecture moment that introduced the idea.
4. The student opens the assignment. Lily switches to Study mode, sketches the setup and asks for the next step. The usage log fills in.
5. The student reviews the log and submits. Their chart shows the concept improving, with the reason.
6. The professor grades the named submission, then sees anonymised AI usage for the assignment and the lecture's hotspot and retention.

## 8. Delivery phases

Each phase ends in something that can be shown. Build one thin path through every layer before widening it.

| Phase | Contents | Exit check |
| --- | --- | --- |
| 0 Foundations | Front-end setup (architecture §5), contracts (#21), courses and subscriptions, access checks, shell and routing, provider adapter, Groq quality check | A student subscribes and opens a lecture, and others are refused where they should be |
| 1 Draw anywhere | Study context, lecture and document workspaces, region ask, richer drawing (#7), three modes | Demo steps 2 and 4 without the log |
| 2 Submit and learn | Assignment workspace, submissions, usage log, events, learner profile, concept evidence | Demo steps 3 to 5 |
| 3 Professor view | Transcript generator, submission review, insights, seeded cohort | Demo steps 1 and 6 |
| 4 Harden | Section 5, rehearsal on demo machines | The full demo runs twice without manual fixes |
| 5 Optional | Course map, graph links, notebook, slide sync | Only after phase 4 |

If time runs short, cut in this order: course map and graph links, notebook, course overview and change tracking, ElevenLabs voice, self-serve transcript editing. Keep drawing anywhere, modes, the usage log and one professor view.

## 9. Open questions

| # | Question | Proposed default |
| --- | --- | --- |
| Q2 | "Questions with their categories like explained…" was cut off. Which categories do you want? | The list in STA-3 |
| Q4 | Should a professor ever see one student's usage log next to their graded submission? | No, ASG-10 |
| Q5 | In Study mode, may Lily ever reveal an assignment solution, for example after the deadline? | No. Past exams only |
| Q7 | Does the usage log include Lily's full replies, or only help level and summaries? | Help level and summaries |
| Q8 | Add TypeScript after the React move lands? | After the demo |
| Q6 | Can we use real material, with the professor's permission, or synthetic and openly licensed only? | Synthetic or openly licensed |

## 10. Acceptance examples

| Given | When | Then |
| --- | --- | --- |
| A paused lecture frame | The student circles a term and asks | Drawings appear on that term and stay aligned in fullscreen |
| An assignment page | The student asks for the answer | Lily gives the basics, asks a question and does not state the solution |
| A past exam question | The student submits an attempt | Lily draws feedback on the page and then explains the solution |
| A wrong check answer, then two right ones | The student opens My learning | The concept's level and its evidence reflect all three |
| A lecture without a transcript | The professor generates one and approves it | Captions and the transcript panel appear |
| A student used Lily on exercise 2 | They open Review and submit | The log shows those turns and matches what is attached |
| A submitted assignment | The professor grades it | The student's name and files appear, without the usage log |
| Submitted assignments from at least k students | The professor opens AI usage | Logs appear under codes with nothing that links them to a name or grade |
| A student with no Lily use | They submit | The log says no Lily use and states that other help is not covered |
| A professor runs two courses | A student subscribes to one | Only that course appears on their home |
| A new lecture is published | A student asks about a concept from an earlier one | Lily links the earlier lecture and timestamp |
| Three or more students asked near one moment | The professor opens statistics | Moment, categories and summary appear without identities |
| Two students did | The professor opens statistics | The moment looks like one with no questions |
| All AI providers are unavailable | A student opens a lecture and a document | Both still work and Lily says she is unavailable |

All evidence is planned. None exists yet.
