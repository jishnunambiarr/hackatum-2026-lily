# Lecture ingestion, context and answer cache

**Priority: very high.** Shapes and SQL are in [contracts](contracts.md) (K6–K8). Order of work is in the [plan](plan.md).

## The idea: one timeline per lecture

Do the heavy work once at upload. At question time, only look things up.

```mermaid
flowchart LR
  subgraph UP["Upload, in the professor's browser"]
    V["Video"] --> AU["Audio"]
    V --> FR["Frame every 2 s"]
    PDF["Slides PDF"] --> PG["Page images and text"]
  end
  AU --> TR["Transcript cues"]
  VTT["Uploaded VTT"] --> TR
  FR --> SY["Sync engine"]
  PG --> SY
  TR --> SY
  SY --> SEG["Segments: time range, slide, cues, keyframe"]
  SEG --> SUM["Summary per segment and outline"]
  SUM --> DB[("Lecture timeline")]
```

A **segment** is the stretch during which one slide (or one view) is shown. It ties together all three sources:

```json
{ "seq": 7, "startSec": 1603, "endSec": 1742, "slidePage": 12,
  "title": "Relaxation step", "summary": "Shows how a shorter path replaces…",
  "match": 0.93 }
```

## Sync engine

1. **Sample** the video every 2 seconds onto a small canvas (64×36, grayscale).
2. **Compare** each sample with the same-size thumbnail of every slide page, using normalized correlation.
3. **Choose** the best page if it scores above a threshold, and prefer the current or next page, since lectures mostly move forward.
4. **Debounce:** a change counts after two samples agree.
5. **Fall back** when nothing matches (camera, blackboard, demo): start a new segment on a large visual change and keep its keyframe.
6. **Attach** transcript cues to segments by time.
7. **Summarize** each segment in two sentences, then build an outline from the titles.

Without slides, steps 5–7 still work. A picture-in-picture camera or a cropped screen lowers match scores, so tune the threshold on the demo lecture. All of it runs in the browser with a canvas and PDF.js, with no video processing server.

## What to send the model

**Not** the video, and not many snapshots. Send a small, layered packet built **on the server** from `lectureId` and `atSec`:

| Layer | Contents | Rough size | When |
| --- | --- | --- | --- |
| Now | The paused frame from the browser | 1 image | Always |
| Near | Verbatim cues from the last 90 s, with timestamps | ~300 tokens | Always |
| Range | Verbatim cues for the asked window, text of its slides, up to 3 slide images | 5 min ≈ 1,000 tokens plus images | Time-range questions |
| Whole | Outline and segment summaries up to now | ~500 tokens | Always for the outline, summaries for long ranges |
| Recall | Earlier segments that match the question | 1–2 segments | "What did they say about X?" |

Rules:

- **Never send anything after `atSec`.** The student has not seen it.
- Prefer verbatim words. Use summaries only for ranges over about 10 minutes.
- Images only where they add something: one per distinct slide in the range, longest-discussed first.
- The browser sends only the current frame. The server loads cues and slides itself, which keeps requests small and access checked.

## "What happened in the past 5 minutes?"

```mermaid
sequenceDiagram
  participant S as Student
  participant T as teach
  participant DB as Timeline
  participant M as Model
  S->>T: Question, frame, lecture id, atSec 1903
  T->>T: Time intent: window 1603 to 1903
  T->>DB: Cues, segments and slides in the window
  DB-->>T: 3 segments, 3 slides
  T->>M: Packet with tagged sources
  M-->>T: Answer citing source tags
  T->>T: Drop citations not in the packet
  T-->>S: Recap with clickable timestamps and slides
```

**Time intent** is a few fixed patterns, with no extra model call:

| Student says | Window |
| --- | --- |
| "past / last N minutes" | `[t − N·60, t]` |
| "what just happened" | `[t − 90, t]` |
| "this slide" | Current segment |
| "previous slide" | Segment before |
| "so far", "from the start" | `[0, t]`, summaries |
| "at 12:30" | `[750 − 60, min(750 + 60, t)]` |
| Anything else | Near layer and current segment |

Sources are tagged in the prompt, for example `[T 26:43] so we relax the edge…` and `[S 12] Relaxation: d[v] = min(…)`. The model returns the tags it used. The server keeps only tags that were really in the packet, so **every citation points at real evidence**.

**What stands out technically:** the video, transcript and slides share one timeline; answers cite clickable moments and pages that the server has verified; nothing from the future leaks; and cost stays near one frame plus about two thousand tokens.

## Cache for common questions

Text answers only, so a repeated question is instant and free.

```mermaid
flowchart TD
  Q["Question"] --> E{"Cacheable?"}
  E -->|"no"| M["Model"]
  E -->|"yes"| L{"Match in this lecture and segment?"}
  L -->|"yes"| H["Return stored text and citations"]
  L -->|"no"| M
  M --> S["Store text if cacheable"]
  H --> R["Still record the question for insights"]
```

- **Cacheable:** explain mode, no earlier dialogue, no selected region, no whiteboard request.
- **Key:** lecture, segment (or time window for recaps), normalized question, content version.
- **Match:** exact first, then trigram similarity of at least 0.6 in Postgres. Embeddings can replace this later.
- **Safety:** a cached answer is labelled, with "Explain again" to bypass it. Raise the threshold if wrong matches appear.
- **Invalidation:** a new transcript, slides or prompt changes the content version.
- **Suggested questions:** show a segment's popular questions as buttons, using the generated tag and never a student's wording, once 3 different students asked.
- **Pre-warm** the demo lecture with "What is this slide about?" and a 5-minute recap.
