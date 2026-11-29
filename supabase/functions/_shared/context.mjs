// Builds the lecture context for one question: what was shown and said up to the
// student's position, never after it. A small base packet goes with every
// question; anything else is fetched by Lily through the lecture tools.
import { lectureTools, runLectureTool } from "./lecture-tools.mjs";
import { clock, createTimeline } from "./timeline.mjs";

const lectureId = /^[a-f0-9-]{36}$/;
const limits = { slide: 1500, spoken: 6000, outline: 2500 };

const numbers = { one: 1, two: 2, three: 3, five: 5, ten: 10, fifteen: 15 };

// Which part of the lecture the question is about, from fixed phrases.
export function resolveWindow(question, atSec, segments = []) {
  const text = question.toLowerCase();
  // Tenths, matching stored times, so a boundary never counts both neighbours.
  const clamp = (value) =>
    Math.round(Math.max(0, Math.min(value, atSec)) * 10) / 10;
  const range = (from, to = atSec, kind = "range") => ({
    from: clamp(from),
    to: clamp(to),
    kind,
  });
  const recent = /(?:last|past|previous)\s+(\d+|[a-z]+)?\s*(min|sec)/.exec(
    text,
  );
  if (recent) {
    const amount = Number(recent[1]) || numbers[recent[1]] || 1;
    return range(atSec - amount * (recent[2] === "min" ? 60 : 1));
  }
  const current = segments.findLastIndex((s) => s.start_sec <= atSec);
  if (/previous slide|last slide|slide before/.test(text) && current > 0) {
    const previous = segments[current - 1];
    return range(previous.start_sec, previous.end_sec, "slide");
  }
  if (/this slide|current slide/.test(text) && current >= 0)
    return range(segments[current].start_sec, atSec, "slide");
  if (/so far|from the (start|beginning)|whole lecture|everything/.test(text))
    return range(0);
  const stamp = /\bat\s+(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\b/.exec(text);
  if (stamp) {
    const at =
      Number(stamp[1] ?? 0) * 3600 + Number(stamp[2]) * 60 + Number(stamp[3]);
    if (at <= atSec) return range(at - 60, at + 60, "moment");
  }
  if (/just (happened|said|now)|what happened|recap/.test(text))
    return range(atSec - 120);
  return range(atSec - 90, atSec, "near");
}

// Order: the slide on screen, then the words, then titles and summaries.
export function buildPacket({ timeline, atSec, question }) {
  const window = resolveWindow(question, atSec, timeline.segments);
  const index = timeline.segmentIndexAt(atSec);
  const current = timeline.segments[index];
  // A segment that is still running may summarize speech the student has not heard.
  const finished = (s) => s.end_sec <= atSec;

  const slide = current?.slide_page
    ? `Slide on screen (${current.slide_page}): ${(timeline.pages.get(current.slide_page) ?? "").slice(0, limits.slide)}`
    : "No slide is matched to this moment.";

  const lines = timeline
    .heardBetween(window.from, window.to, atSec)
    .map((cue) => `[${clock(cue.start_sec)}] ${cue.body}`)
    .join("\n");
  const spoken =
    lines.length > limits.spoken
      ? `Most recent words (earlier ones: use get_transcript):\n${lines.slice(-limits.spoken)}`
      : `Spoken from ${clock(window.from)} to ${clock(window.to)}:\n${lines || "(no speech in this range)"}`;

  // Newest first until the budget runs out, then shown in lecture order.
  const outline = [];
  let used = 0;
  for (let i = index; i >= 0; i--) {
    const s = timeline.segments[i];
    const line =
      `[${clock(s.start_sec)}]` +
      (s.slide_page ? ` slide ${s.slide_page}` : "") +
      ` ${finished(s) ? (s.title ?? "") : "(still being explained)"}` +
      (finished(s) && s.summary && i >= index - 6 ? `: ${s.summary}` : "");
    if (used + line.length > limits.outline) break;
    used += line.length;
    outline.unshift(line);
  }

  const text = [
    `The student is paused at ${clock(atSec)} (${Math.floor(atSec)} seconds). Nothing later has been shown to them.`,
    slide,
    spoken,
    outline.length ? "Titles and summaries so far:" : "",
    ...outline,
  ]
    .filter(Boolean)
    .join("\n");

  const citations = timeline
    .segmentsBetween(window.from, window.to)
    .slice(-4)
    .map((s) => {
      const at = Math.max(s.start_sec, window.from);
      return { atSec: at, label: clock(at), page: s.slide_page ?? null };
    });
  return {
    text,
    window,
    segmentSeq: current?.seq ?? null,
    citations,
    tools: lectureTools,
    // Records what each call looked at, so the answer lists it as a source.
    run(name, args) {
      const result = runLectureTool(timeline, atSec, name, args);
      for (const found of result.citations)
        if (!citations.some((c) => c.label === found.label))
          citations.push(found);
      return result.text;
    },
  };
}

// Warm function instances keep recent lectures, so a question costs one small
// access check instead of reloading the timeline.
const cache = new Map();
const cacheSize = 20;

// Reads with the caller's own token, so row-level security decides access.
// Returns null when there is no lecture context to add.
export async function buildContext(
  input,
  { supabaseUrl, headers, fetchImpl = fetch, signal },
) {
  const { kind, id, atSec } = input?.context ?? {};
  if (
    kind !== "lecture" ||
    !lectureId.test(id ?? "") ||
    !Number.isFinite(atSec) ||
    atSec < 0 ||
    typeof input.question !== "string"
  )
    return null;
  async function rows(table, query) {
    const url = new URL("/rest/v1/" + table, supabaseUrl);
    url.search = new URLSearchParams({ lecture_id: "eq." + id, ...query });
    const response = await fetchImpl(url, { headers, signal });
    if (!response.ok) throw new Error("Could not read the lecture timeline.");
    return response.json();
  }
  async function all(table, query) {
    const result = [];
    for (let offset = 0; ; offset += 1000) {
      const page = await rows(table, {
        ...query,
        offset: String(offset),
        limit: "1000",
      });
      result.push(...page);
      if (page.length < 1000) return result;
    }
  }
  try {
    // Visible only to someone who may read the lecture, and changes on reprocessing.
    const [state] = await rows("lecture_ingestions", {
      select: "status,updated_at",
    });
    if (!state) return null;
    const key = `${supabaseUrl}|${id}|${state.updated_at}`;
    let timeline = state.status === "ready" ? cache.get(key) : null;
    if (!timeline) {
      const [cues, segments, slides] = await Promise.all([
        all("lecture_cues", {
          select: "start_sec,end_sec,body",
          order: "start_sec",
        }),
        all("lecture_segments", {
          select: "seq,start_sec,end_sec,slide_page,title,summary",
          order: "seq",
        }),
        all("lecture_slides", { select: "page,body", order: "page" }),
      ]);
      if (!cues.length) return null;
      timeline = createTimeline({ cues, segments, slides });
      if (state.status === "ready") {
        cache.set(key, timeline);
        if (cache.size > cacheSize) cache.delete(cache.keys().next().value);
      }
    }
    return buildPacket({ timeline, atSec, question: input.question });
  } catch {
    // The tutor can still answer from the frame alone.
    return null;
  }
}
