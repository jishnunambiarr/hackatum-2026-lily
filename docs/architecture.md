# Lily architecture

**Draft v0.4, proposed.** Covers what `main` does today and the target in the [product spec](specs/product-spec.md) and [pages blueprint](specs/pages.md). Tracked in [#21](https://github.com/jishnunambiarr/hackatum-2026-lily/issues/21).

In the diagrams, **solid boxes are built** and **dashed boxes are proposed**.

## 1. Today

```mermaid
flowchart LR
  B["Browser studio<br/>library, player, Lily"]
  subgraph Local["Local mode"]
    N["Node studio<br/>/lectures and /teach"]
    D[("Disk library")]
  end
  subgraph Hosted["Hosted mode"]
    V["Vercel static site"]
    A["Supabase Auth"]
    P[("Postgres with RLS")]
    S[("Private Storage")]
    T["teach Edge Function"]
  end
  O["OpenAI"]
  E["ElevenLabs"]

  B --> N
  N --> D
  N --> O
  V --> B
  B --> A
  B --> P
  B --> S
  B --> T
  T --> A
  T --> O
  T --> E
```

Gaps: `teach` receives no lecture or page, accepts any signed-in user and has no usage limit. There are no courses, documents, events or learner data, and OpenAI is not a free service.

## 2. System context

```mermaid
flowchart TD
  ST(["Student"])
  PR(["Professor"])
  AD(["Admin"])
  L["Lily"]
  G["Groq: model and transcription"]
  VO["Voice: browser or ElevenLabs"]

  ST -->|"watches, circles, asks, attempts"| L
  L -->|"drawn explanations and learning chart"| ST
  PR -->|"lectures, sheets, exams"| L
  L -->|"cohort statistics"| PR
  AD -->|"roles and courses"| L
  L --> G
  L --> VO

  classDef planned stroke-dasharray: 5 5
  class G planned
```

## 3. The entire suggested app

```mermaid
flowchart TD
  subgraph CLIENT["Browser"]
    PG["Pages"]
    subgraph SURF["Surfaces"]
      PL["Video player"]
      DV["Document viewer"]
      WB["Whiteboard"]
    end
    DE["Drawing engine"]
    LC["Lily companion"]
    EC["Event collector"]
    MEDIA["Media tools: audio and PDF extraction"]
    DL["Data access layer"]
  end
  subgraph EDGE["Supabase Edge Functions"]
    TF["teach"]
    EF["events"]
    TR["transcribe"]
    IG["ingest"]
    MF["my-data"]
    SB["submissions"]
  end
  subgraph ENGINE["Server engines"]
    CB["Context builder"]
    MP["Mode policy"]
    PV["Plan validator"]
    PA["Provider adapter"]
    LP["Profile updater"]
  end
  subgraph DATA["Supabase data"]
    CORE[("Courses, materials, cues")]
    FILES[("Files")]
    VEC[("Vector index")]
    PERS[("Learner data")]
    EVT[("Pseudonymous events")]
    AGG["Threshold views"]
  end
  EXT["Groq, OpenAI optional, ElevenLabs optional"]

  PG --> SURF
  LC --> DE
  DE --> SURF
  SURF -.-> EC
  PG --> DL
  LC --> DL
  MEDIA -.-> DL
  DL --> TF
  EC -.-> EF
  DL -.-> TR
  DL -.-> IG
  DL -.-> MF
  DL -.-> SB
  SB -.-> PERS
  DL --> CORE
  DL --> FILES
  DL -.-> AGG
  TF -.-> MP
  TF -.-> CB
  TF --> PV
  TF -.-> PA
  PA -.-> EXT
  TR -.-> PA
  CB -.-> CORE
  CB -.-> VEC
  CB -.-> PERS
  IG -.-> VEC
  EF -.-> EVT
  EF -.-> LP
  LP -.-> PERS
  MF -.-> PERS
  AGG -.-> EVT

  classDef planned stroke-dasharray: 5 5
  class DV,EC,MEDIA,EF,TR,IG,MF,CB,MP,PA,LP,CORE,VEC,PERS,EVT,AGG,SB planned
```

Everything runs in the browser, Supabase and external providers. **There is no separate server or worker to host.** Heavy media work happens in the professor's browser, which keeps the platform on free tiers.

| Layer | Owns | May call | Must never |
| --- | --- | --- | --- |
| Pages and surfaces | Rendering and interaction | Client services | Call a database or provider |
| Client services | Routing, state, data access, event batching, media extraction | Edge Functions, access-controlled reads and uploads | Hold provider or service keys |
| Edge Functions | Authentication, access, limits, validation | Engines, data, providers | Trust a role, mode or learner key sent by the browser |
| Engines | Context, mode, adaptation, provider choice | Data, providers | Be reachable from a browser |
| Data | Storage, access rules, thresholds | Nothing upward | Give professors per-student rows |
| Providers | Inference, transcription, voice | Nothing | Receive identity or more context than needed |

## 4. Logic engines

```mermaid
flowchart TD
  subgraph PAGES["Pages"]
    SP["Study workspaces"]
    HP["Home, courses, my learning"]
    PP["Professor pages"]
  end
  E1["E1 Identity and access"]
  E2["E2 Courses and content"]
  E3["E3 Tutor"]
  E4["E4 Mode policy"]
  E5["E5 Learner profile"]
  E6["E6 Events and statistics"]
  E7["E7 Media pipeline"]
  E8["E8 Submissions and usage log"]
  E9["E9 Concept graph"]
  E10["E10 Provider adapter"]

  SP --> E3
  SP --> E8
  SP --> E6
  HP --> E2
  HP --> E5
  PP --> E2
  PP --> E7
  PP --> E6
  PP --> E8
  E3 --> E4
  E3 --> E2
  E3 --> E5
  E3 --> E9
  E3 --> E10
  E3 --> E8
  E3 --> E6
  E6 --> E5
  E7 --> E10
  E7 --> E9
  E8 --> E6
  E1 -.->|"guards every call"| E3

  classDef planned stroke-dasharray: 5 5
  class SP,HP,PP,E4,E5,E6,E7,E8,E9,E10 planned
```

| Engine | Runs as | Owns | Main inputs → outputs |
| --- | --- | --- | --- |
| E1 Identity and access | Auth, database policies, shared function code | Profiles, subscriptions, consent | Token and item → allow or refuse |
| E2 Courses and content | Database, Storage | Courses, items, release dates, files | Course id → ordered items |
| E3 Tutor | `teach` function | Lily sessions, explanations | Study context and question → validated plan |
| E4 Mode policy | Module inside `teach` | Attempt state | Item kind and attempts → mode and output rules |
| E5 Learner profile | Database function | Concept states, evidence, preferences | Evidence → levels and summary |
| E6 Events and statistics | `events` function, database views | Events | Event batches → thresholded numbers |
| E7 Media pipeline | `transcribe`, `ingest`, browser tools | Jobs, cues, chunks | Files → searchable, citable text |
| E8 Submissions and log | `submissions` function, database | Drafts, submissions, grades, usage logs, code map | Work and tutor turns → named grading, anonymised usage |
| E9 Concept graph | Database, `ingest` step | Concepts, links, mentions | New content → graph; concept → where to go |
| E10 Provider adapter | Shared function code | Quotas, usage | Task → provider result or clear failure |

Only an engine writes its own tables. Others read through its functions.

## 5. How to build it

### Front end

**Decided: React and Vite**, with Radix components, in #24. It builds the same static site for Vercel. #24 supersedes the page split in #19; its ideas (pages, data layer, stores, design tokens) should carry into the React code. TypeScript can follow after the demo. The layout below is the target, written for either language. All libraries are free and open source: PDF.js for documents, a canvas layer for drawing, KaTeX for formulas, a graph library for the course map.

```text
apps/web/src/
  app/          routes, shell, providers
  pages/        one folder per page in the blueprint
  features/     lily, player, documents, drawing, assignment, profile, insights, graph
  data/         one client per engine
  ui/           design tokens and shared components
packages/contracts/   schemas and fixtures shared by web and functions
supabase/
  functions/    teach, events, transcribe, ingest, submissions, my-data
  functions/_shared/   access, mode, context, providers
  migrations/
```

Rules: pages compose features; features call `data/`; only `data/` talks to Supabase; both sides import the same contract schemas.

### Order of work

1. Contracts and migrations for courses, subscriptions and access.
2. Shell, routing and the study context.
3. One thin path end to end: subscribe, open a lecture, circle, get a drawing.
4. Documents and modes on the same path.
5. Assignment, usage log and submission.
6. Events, profile and professor views.

Each step ships behind its contract with fixtures, so several people can work at once.

## 6. Draw and explain anywhere

### 6.1 One drawing engine over any surface

```mermaid
flowchart LR
  subgraph S["Surface interface"]
    V["Video frame"]
    D["Document page"]
    W["Whiteboard"]
  end
  S -->|"snapshot, size, locator"| ASK["Ask request"]
  SEL["Student region"] --> ASK
  ASK --> T["teach"]
  T -->|"plan v2 in normalised coordinates"| DE["Drawing engine"]
  DE --> OV["Overlay on the same surface"]

  classDef planned stroke-dasharray: 5 5
  class D,SEL,DE planned
```

Each surface implements one interface, so Lily and the drawing engine never care whether they are looking at a video or a PDF:

| Method | Returns |
| --- | --- |
| `snapshot()` | JPEG of what the student sees, with its size |
| `locator()` | `{ kind, id, atSec }` or `{ kind, id, page }` |
| `selection()` | Region the student marked, as normalised coordinates, or null |
| `overlay()` | Canvas that stays aligned through resize, zoom, scroll and fullscreen |
| `events` | Stream of surface events for the collector |

### 6.2 Teaching plan v2

| Part | Contents |
| --- | --- |
| `version`, `mode` | `2`, and the mode the server chose |
| `steps[]` | `narration`, `actions[]`, `citations[]` |
| `actions[]` | `path`, `arrow`, `box`, `ellipse`, `highlight`, `label`, `formula` on the surface; `node`, `edge`, `update` on the whiteboard |
| Coordinates | 0 to 1 of the snapshot, origin top left |
| `turn` | Either `check` (choices and hint) or `prompt` (waits for the student's attempt) |
| Limits | Fixed caps on steps, actions, points and text, validated before the browser sees them |

Version 1 stays accepted while the client migrates.

### 6.3 A tutoring turn

```mermaid
sequenceDiagram
  participant S as Student
  participant UI as Surface and Lily
  participant T as teach
  participant P as Mode policy
  participant C as Context builder
  participant M as Model
  S->>UI: Circle a spot and ask
  UI->>T: Question, snapshot, locator, selection
  T->>T: Session, course access, consent, limits
  T->>P: Material type and attempts so far
  P-->>T: Mode and output rules
  T->>C: Build context
  C->>C: Cues or pages, retrieval, profile summary
  C-->>T: Context with citable sources
  T->>M: Mode prompt and plan schema
  M-->>T: Plan
  T->>T: Validate shape and mode rules, retry once
  T-->>UI: Plan with citations
  UI->>UI: Draw and narrate step by step
  S->>UI: Answer or attempt
  UI->>T: Attempt for the same exercise
  T-->>UI: Feedback plan
```

## 7. Modes

```mermaid
flowchart TD
  Q["Ask"] --> K{"Material type"}
  K -->|"lecture or slides"| E["Explain"]
  K -->|"assignment"| S["Study"]
  K -->|"past exam"| X["Exam"]
  X <-->|"student switches"| S
```

```mermaid
stateDiagram-v2
  [*] --> orient
  orient --> ask: basics given
  ask --> attempt: student answers
  attempt --> hint: not yet right
  hint --> ask
  attempt --> next: right
  next --> ask: more steps
  next --> [*]: complete
```

That second diagram is Study mode. Exam mode starts at `attempt` and gives feedback after it. The server stores the attempt state, so the browser cannot skip ahead. Solutions uploaded by a professor are used to judge attempts and are left out of the context until the mode allows an explanation.

## 8. Continuously learning profile

```mermaid
flowchart LR
  EV["Answers, attempts, repeats, replays, self-rating"] --> UP["Profile updater"]
  UP --> CS[("Concept state with evidence")]
  CS --> CH["My learning chart"]
  CS --> CTX["Context builder"]
  PF["Preferences"] --> CTX
  CTX --> L["Lily adapts depth, examples, pace"]
  L --> EV
  ST(["Student"]) -->|"correct, reset, switch off"| CS

  classDef planned stroke-dasharray: 5 5
  class EV,UP,CS,CH,CTX,PF,L planned
```

Update rule, version 1, deliberately simple and explainable:

- Each concept holds a score `m` from 0 to 1 and an evidence count.
- New evidence moves it: `m ← m + a·w·(o − m)`, where `o` is the outcome from 0 to 1, `w` the weight of that evidence type and `a` a step size. Starting values: `a = 0.4`; graded attempt `w = 1`, check answer `0.7`, self-rating `0.4`, repeated question or replay `0.2` with `o = 0`.
- Old evidence fades toward "unsure" over weeks.
- Bands: new (fewer than two pieces of evidence), shaky (`m < 0.4`), getting there (`< 0.75`), solid.

These numbers are starting guesses to tune. The model receives only a short summary of relevant concepts and preferences, never identity or raw history.

## 9. Content pipelines

### 9.1 Transcript generation

```mermaid
sequenceDiagram
  participant P as Professor browser
  participant F as transcribe
  participant G as Groq Whisper
  participant DB as Database and Storage
  P->>P: Decode audio, mono 16 kHz, 5-minute segments
  P->>F: Create job
  loop Each segment
    P->>F: Segment
    F->>F: Owner check and quota
    F->>G: Audio
    G-->>F: Timestamped text
    F->>DB: Save segment cues
    F-->>P: Progress
  end
  P->>DB: Review and edit
  P->>F: Approve
  F->>DB: Publish WebVTT and index cues
```

Five minutes of 16 kHz mono 16-bit audio is under 10 MB. Finished segments are saved, so a closed tab resumes where it stopped.

```mermaid
stateDiagram-v2
  [*] --> transcribing
  transcribing --> paused: tab closed or quota reached
  paused --> transcribing: resume
  transcribing --> review: all segments done
  review --> published: approve
  published --> [*]
```

### 9.2 Documents

```mermaid
flowchart LR
  U["Professor picks PDF"] --> X["Browser: pages and text"]
  X --> UP["Upload file"]
  X --> IG["ingest: chunks by page"]
  IG --> EM["gte-small embeddings"]
  EM --> VEC[("Vector index")]
  IG --> CP["Suggest concepts"]
  CP --> AP["Professor approves"]

  classDef planned stroke-dasharray: 5 5
  class U,X,UP,IG,EM,VEC,CP,AP planned
```

## 10. Events, statistics and the privacy boundary

```mermaid
flowchart TD
  SF["Surfaces and Lily"] -->|"event batch with session token"| E["events"]
  E --> V["Validate and rate limit"]
  V -->|"personalisation consent"| PL[("Learner data, keyed by user")]
  V -->|"statistics consent"| K["Learner key: HMAC of user and course"]
  K --> EV[("Events, keyed by pseudonym")]
  EV --> AG["Database functions apply threshold k"]
  AG --> D["Professor: retention, hotspots, categories, summaries"]
  PL --> ME["Student: My learning"]

  classDef planned stroke-dasharray: 5 5
  class SF,E,V,PL,K,EV,AG,D,ME planned
```

- The learner key is derived on the server with a secret and never reaches a browser.
- Professors call aggregate functions only. #13 and #22 currently filter in the browser and let owners read rows; this design moves both into the database.
- The category and the neutral summary of a question come from the same model call as its explanation. The student's wording is not stored in statistics.
- If professors are to see named students instead (open question Q1), this boundary, the consent flow and the legal basis all change.

Event, version 1:

| Field | Meaning |
| --- | --- |
| `v`, `type` | Version; `play`, `pause`, `seek`, `rate`, `watch_span`, `leave`, `page_view`, `question`, `attempt`, `answer`, `lost` |
| `surface` | `{ kind, id }` |
| `sessionId` | One viewing |
| `at`, `to` | Seconds or page, and the end of a span or seek |
| `occurredAt` | Client time |
| `data` | Type-specific values such as concept, category or outcome. No free text |

Question categories and summaries are added by `teach` on the server.

## 11. Submissions and the AI usage log

```mermaid
sequenceDiagram
  participant S as Student
  participant T as teach
  participant E8 as submissions
  participant DB as Database
  participant P as Professor
  S->>T: Ask inside an assignment
  T->>T: Study mode, validate plan
  T->>DB: Append usage entry for this student and assignment
  T-->>S: Plan
  S->>E8: Review draft and log
  E8-->>S: Exactly what will be attached
  S->>E8: Submit
  E8->>DB: Store named submission, freeze log under a random code
  P->>E8: Open grading
  E8-->>P: Names and files, no logs
  P->>E8: Grade and feedback
  E8-->>S: Grade and feedback
  P->>E8: Open AI usage
  E8-->>P: Logs under codes, no names, files or grades
```

```mermaid
flowchart LR
  ST(["Student"]) --> SUB[("Submission: student, files, grade")]
  ST --> LOG[("Usage log: random code, entries")]
  MAP[("Code map<br/>service only")] -.-> LOG
  SUB --> G["Grading view"]
  LOG --> U["Anonymised AI usage view"]
  G --> PR(["Professor"])
  U --> PR

  classDef planned stroke-dasharray: 5 5
  class ST,SUB,LOG,MAP,G,U,PR planned
```

- The server writes log entries during the tutor turn, so the browser cannot skip or edit them. If an entry cannot be saved, the turn fails.
- The two views share no key, ordering or exact time, so a professor cannot join a log to a named submission.
- Usage logs are hidden until at least k students have submitted.
- Codes differ per assignment and are separate from the statistics learner key.

## 12. Concept graph (optional)

```mermaid
flowchart LR
  NL["New approved transcript or released assignment"] --> X["Extract concepts with evidence"]
  X --> M{"Matches an existing concept?"}
  M -->|"yes"| AD["Add mention"]
  M -->|"no"| NEW["Add concept"]
  AD --> L["Propose links"]
  NEW --> L
  L --> G[("Course graph")]
  G --> MAP["Course map, same for everyone"]
  Q["Student is confused"] --> R["Find concept, walk to prerequisites"]
  G --> R
  R --> GO["Lecture and timestamp to revisit"]

  classDef planned stroke-dasharray: 5 5
  class NL,X,M,AD,NEW,L,G,MAP,Q,R,GO planned
```

| Table | Contents |
| --- | --- |
| `concepts` | Course, name, short description, embedding |
| `concept_mentions` | Concept, item, timestamp or exercise, kind: introduced, used, assessed |
| `concept_links` | From, to, type: prerequisite, part of, related; supporting mentions; confidence |

- Postgres is enough: a course has hundreds of concepts, walked with a recursive query. No graph database.
- Matching uses embedding similarity, then a model check for close cases. Duplicates are the main risk, hence the professor's merge tool.
- A prerequisite link needs the first concept to be introduced no later than the second.
- Retrieval with the graph: find the closest concept, collect its mentions and one or two prerequisite steps, filter by release date, and pass those passages to the tutor as citations.
- Reading is built in two steps: concepts and mentions first, which the learner profile needs anyway, then links and the map.

## 13. Data model

```mermaid
erDiagram
  PROFILE ||--o{ COURSE : teaches
  PROFILE ||--o{ SUBSCRIPTION : has
  COURSE ||--o{ SUBSCRIPTION : receives
  COURSE ||--o{ ITEM : contains
  ITEM ||--o{ CHUNK : split_into
  ITEM ||--o{ EXERCISE : lists
  COURSE ||--o{ CONCEPT : defines
  CONCEPT ||--o{ MENTION : evidenced_by
  ITEM ||--o{ MENTION : contains
  CONCEPT ||--o{ LINK : connects
  PROFILE ||--o{ LILY_SESSION : holds
  LILY_SESSION ||--o{ TURN : has
  EXERCISE ||--o{ ATTEMPT : receives
  PROFILE ||--o{ ATTEMPT : makes
  PROFILE ||--o{ CONCEPT_STATE : has
  CONCEPT ||--o{ CONCEPT_STATE : tracked_as
  CONCEPT_STATE ||--o{ EVIDENCE : explained_by
  PROFILE ||--o{ DRAFT : writes
  ITEM ||--o{ SUBMISSION : receives
  PROFILE ||--o{ SUBMISSION : hands_in
  ITEM ||--o{ USAGE_LOG : collects
  USAGE_LOG ||--o{ USAGE_ENTRY : contains
  USAGE_LOG ||--|| CODE_MAP : resolved_by
  PROFILE ||--o{ CONSENT : gives
  ITEM ||--o{ EVENT : summarised_by

  ITEM {
    uuid id
    uuid course_id
    text kind
    timestamp release_at
    timestamp due_at
  }
  SUBMISSION {
    uuid user_id
    uuid item_id
    timestamp submitted_at
    text grade
  }
  USAGE_LOG {
    uuid code
    uuid item_id
  }
  CODE_MAP {
    uuid code
    uuid user_id
  }
  USAGE_ENTRY {
    uuid exercise_id
    text help_level
    text category
    text summary
  }
  EVENT {
    bytes learner_key
    uuid item_id
    text type
    numeric position
  }
```

`ITEM` covers lectures, slides, assignments and exams, so access, release dates, events and citations work the same for all. Today's `lectures` table becomes the first kind of item through a migration. `PROFILE` and lectures exist today; the rest is proposed. `EVENT` has no relation to `PROFILE`.

## 14. Providers and free-tier design

```mermaid
flowchart LR
  F["Edge Functions"] --> A["Provider adapter"]
  A --> Q{"Quota and health"}
  Q -->|"default"| G["Groq"]
  Q -->|"optional paid"| O["OpenAI"]
  Q -->|"none available"| X["Clear message, playback continues"]
```

- The adapter offers `explain`, `transcribe`, `embed` and `speak`. Model names are configuration.
- Per-student daily limits protect shared quotas. A rate-limit reply becomes a "try again" message.
- Voice defaults to the browser. ElevenLabs is optional.
- Limits and sources are in [spec section 6](specs/product-spec.md#6-free-tier-plan).

## 15. Contracts

| Id | Boundary | State | Change |
| --- | --- | --- | --- |
| C1 | Host → browser: configuration, catalog | Built | Catalog from courses |
| C2 | Browser ↔ Supabase: session, roles | Built | Enrolment |
| C3 | Browser ↔ library: lectures, files | Built | Courses, materials, transcript attachment |
| C4 | Browser ↔ `teach` | Built (v1) | v2: locator, selection, mode, citations |
| C5 | Browser ↔ `teach`: narration | Built | Optional |
| C6 | Surface interface (inside the browser) | New | Section 4.1 |
| C7 | Functions → provider adapter | New | Replaces direct provider calls |
| C8 | Browser → `events` | New | Event v1 |
| C9 | Database → professor | In progress | Threshold functions |
| C10 | Browser ↔ `transcribe`, `ingest` | New | Job and segment states |
| C11 | Student ↔ own data | New | Profile, correction, export, deletion |
| C12 | Page → Lily: study context | New | [Blueprint §2](specs/pages.md#2-shell-on-every-signed-in-page) |
| C13 | Browser ↔ courses and subscriptions | New | Open subscription |
| C14 | Browser ↔ `submissions`: drafts, log preview, submit, grading, anonymised usage | New | Section 11 |
| C15 | Tutor → concept graph: concept lookup and where to go | New | Section 12 |

Every contract has a version, is validated by the receiver, has one shared fixture, and stays backward compatible for one release.

## 16. Deployment

```mermaid
flowchart LR
  U["Browser"] --> V["Vercel: static app"]
  U --> SB
  subgraph SB["Supabase free project"]
    AU["Auth"]
    FN["Edge Functions"]
    PG[("Postgres, RLS, pgvector")]
    ST[("Storage")]
  end
  FN --> X["Providers"]
```

The local Node studio remains a development mode without the new features. _Assumption_

## 17. Decisions to record

| Decision | Leaning |
| --- | --- |
| Media processing in the browser instead of a worker | Yes |
| Provider adapter with Groq as default | Yes, after a drawing quality check |
| One surface interface for video, documents and whiteboard | Yes |
| Mode chosen and attempt state kept on the server | Yes |
| Profile by explainable rules | Yes |
| Pseudonym per course, threshold in the database | Yes |
| Frontend framework | Decided: React and Vite (#24) |
| One `items` model for all course content | Yes |
| Named grading, with usage logs unlinkable under codes | Yes |
| Concept graph in Postgres | Yes |

## 18. Adding a feature

1. Name the layers it touches and the contracts it changes.
2. Update the contract and its fixture before either side.
3. State which personal data it adds, who can read it and when it expires.
4. Take a new migration timestamp and the next decision number, and recheck both before merging.
