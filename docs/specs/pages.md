# Platform blueprint: pages, data and engines

**Draft v0.4, proposed.** Part of the [product spec](product-spec.md). Engines (E1–E10) and their diagrams are in the [architecture](../architecture.md#4-logic-engines).

Lily is the place a student studies. They arrive, see what to do next, work through lectures, sheets and exams, submit, and see how they are doing, without leaving the platform. Pages are built around that day, and Lily is present wherever there is something to study.

## 1. Engines at a glance

| Id | Engine | Does |
| --- | --- | --- |
| E1 | Identity and access | Sessions, roles, subscriptions, release dates, consent |
| E2 | Courses and content | Courses, lectures, materials, assignments, files |
| E3 | Tutor | Lily's turns: context, model call, plan validation, drawing plan, narration |
| E4 | Mode policy | Chooses Explain, Study or Exam and tracks attempts |
| E5 | Learner profile | Concept levels, evidence, preferences, "review next" |
| E6 | Events and statistics | Collects events, applies the threshold, serves professor numbers |
| E7 | Media pipeline | Transcripts, document text, chunks, embeddings |
| E8 | Submissions and AI usage log | Drafts, submitting, grading, the usage log, anonymised usage view |
| E9 | Concept graph | Concepts, links, "go watch this", course map |
| E10 | Provider adapter | Model, transcription, embeddings and voice, with quotas |

## 2. Shell on every signed-in page

| Part | Purpose | Needs | Engines |
| --- | --- | --- | --- |
| Top bar | Course switcher, search, account | Profile, subscriptions | E1, E2 |
| Side navigation | Role-based sections | Role | E1 |
| Lily dock | Chat, voice, current mode, history. Reads the **study context** of the page | Page context (below), preferences | E3, E4, E5 |
| Notices | Upload and transcript progress, quota messages | Job states | E7, E10 |

**Study context** is the one contract between a page and Lily. A page publishes it, and Lily never reads page internals:

```json
{
  "courseId": "…",
  "item": { "kind": "lecture | material | assignment | exam", "id": "…" },
  "position": { "atSec": 754 },
  "surface": "video | document | whiteboard",
  "selection": { "x": 0.2, "y": 0.3, "w": 0.1, "h": 0.05 }
}
```

The browser's context is a request, not a fact: E1 checks access and E4 chooses the mode from the stored item.

## 3. Sitemap

```mermaid
flowchart TD
  IN["Welcome and sign-in"] --> ON["Onboarding"]
  ON --> H["Student home"]
  ON --> TH["Teaching home"]
  H --> CAT["Course catalog"]
  H --> CH["Course home"]
  H --> ML["My learning"]
  H --> NB["Notebook"]
  H --> SET["Settings and privacy"]
  CH --> LW["Lecture workspace"]
  CH --> DW["Document workspace"]
  CH --> AW["Assignment workspace"]
  CH --> EX["Exam practice"]
  CH --> MAP["Course map"]
  AW --> SUB["Review and submit"]
  TH --> CM["Course manager"]
  CM --> CE["Content editor"]
  CM --> AM["Assignment manager"]
  AM --> SR["Grading"]
  AM --> AU["Anonymised AI usage"]
  CM --> INS["Insights"]
  AD["Admin console"]
```

## 4. Student pages

| Page | Route | The student can | Needs | Engines | Pri |
| --- | --- | --- | --- | --- | --- |
| Welcome and sign-in | `/welcome` | Learn what Lily does, sign in, browse the public catalog | Public course list | E1, E2 | P0 |
| Onboarding | `/onboarding` | Choose role, set preferences, make consent choices | Profile | E1, E5 | P0 |
| Home | `/home` | Continue where they left off, see what is due, review suggestions | Subscriptions, progress, deadlines, weak concepts | E2, E5 | P1 |
| Course catalog | `/courses` | Search all courses, subscribe and unsubscribe | Courses, professors, subscription state | E2, E1 | P0 |
| Course home | `/course/:id` | See the semester in order: lectures, sheets, exams, what is new | Items with release and due dates, own progress | E2, E5 | P0 |
| Lecture workspace | `/course/:id/lecture/:lid` | Watch, read the transcript, circle and ask, mark "I'm lost", get a recap, jump to related lectures | Signed video URL, cues, chapters, resume position | E2, E3, E4, E6, E9 | P1 |
| Document workspace | `/course/:id/material/:mid` | Read slides or sheets, select and ask, see Lily draw on the page | File, page text, saved explanations | E2, E3, E4, E6 | P1 |
| Assignment workspace | `/course/:id/assignment/:aid` | Work through exercises with Lily in Study mode, write or upload an answer, watch the AI usage log grow | Exercises, draft, due date, usage log | E3, E4, E5, E8 | P1 |
| Review and submit | `…/assignment/:aid/submit` | Check files and the exact usage log, then submit. See status and feedback | Draft, log preview, deadline | E8, E1 | P1 |
| Exam practice | `/course/:id/exam/:eid` | Attempt questions, switch to Study, get drawn feedback | Questions, attempts, hidden solutions | E3, E4, E5 | P1 |
| Course map | `/course/:id/map` | Explore how concepts connect and open the lecture moment for each | Graph for released content | E9, E2 | P3 |
| My learning | `/learning` | See the chart, evidence and trend, correct or reset | Concept states, evidence | E5 | P1 |
| Notebook | `/notebook` | Reopen and replay saved explanations and bookmarks | Saved plans and snapshots | E3, E2 | P2 |
| Settings and privacy | `/settings` | Preferences, consent, export, delete | Profile, consent record | E1, E5, E6 | P1 |

## 5. Professor pages

| Page | Route | The professor can | Needs | Engines | Pri |
| --- | --- | --- | --- | --- | --- |
| Teaching home | `/teach` | See all their courses, pending reviews and jobs | Owned courses, job states | E2, E7 | P0 |
| Course manager | `/teach/course/:id` | Create and edit a course, order the semester, set release dates | Course, items | E2, E1 | P0 |
| Content editor | `/teach/course/:id/content` | Upload videos and PDFs, generate and correct transcripts, approve concepts | Files, jobs, draft cues, suggested concepts | E2, E7, E9 | P1 |
| Assignment manager | `/teach/course/:id/assignments` | Publish sheets and exams, set due dates and modes, add solutions, say what the usage log is used for | Assignments, policy | E2, E4, E8 | P1 |
| Grading | `/teach/assignment/:aid/grading` | Read each student's submission, grade it, give feedback | Named submissions, no usage logs | E8 | P1 |
| AI usage | `/teach/assignment/:aid/usage` | Read usage logs under random codes and see class totals | Frozen logs without identity | E8, E6 | P1 |
| Insights | `/teach/course/:id/insights` | Retention, hotspots, categories, common questions, AI usage across an assignment | Thresholded aggregates | E6, E8 | P1 |

## 6. Admin

| Page | Route | The admin can | Engines | Pri |
| --- | --- | --- | --- | --- |
| Admin console | `/admin` | Manage users and roles, approve professors, see quotas and failed jobs, handle data requests | E1, E10 | P1 |

## 7. The two workspaces that matter most

### Lecture workspace

```text
┌───────────────────────────────────────┬────────────────────────┐
│ Video with drawing layer              │ Tabs: Transcript       │
│                                       │       Related          │
│ [controls · chapters · markers]       │       My notes         │
├───────────────────────────────────────┴────────────────────────┤
│ "I'm lost"   Recap last 5 min        Lily dock (Explain mode)  │
└────────────────────────────────────────────────────────────────┘
```

### Assignment workspace

```text
┌───────────────────────────────┬────────────────────────────────┐
│ Sheet with drawing layer      │ My answer: text, upload        │
│ [exercise list and progress]  │ AI usage log (read only, live) │
├───────────────────────────────┴────────────────────────────────┤
│ Lily dock (Study mode)                      Review and submit  │
└────────────────────────────────────────────────────────────────┘
```

On narrow screens each right column becomes a tab, and Lily opens as a bottom sheet.

## 8. States every page handles

Loading, empty with a next step, error with retry, not subscribed (offer to subscribe), not released yet, signed out, and AI unavailable.
