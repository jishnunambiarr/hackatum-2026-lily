import { createIngestHandler } from "../supabase/functions/ingest/handler.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { wordsToCues } from "../supabase/functions/_shared/transcribe.mjs";
import {
  makeWindows,
  toSegments,
  windowLength,
} from "../supabase/functions/_shared/sync.mjs";
import {
  buildPacket,
  resolveWindow,
} from "../supabase/functions/_shared/context.mjs";
import { createTimeline } from "../supabase/functions/_shared/timeline.mjs";

const word = (text, start, end) => ({ type: "word", text, start, end });
const space = { type: "spacing", text: " " };
const cue = (start_sec, end_sec, body) => ({ start_sec, end_sec, body });

test("words group into cues at sentence ends and pauses", () => {
  const cues = wordsToCues([
    word("Graphs", 0, 1),
    space,
    word("matter.", 1.2, 3.5),
    space,
    word("Next", 6, 6.4),
  ]);
  assert.deepEqual(cues, [cue(0, 3.5, "Graphs matter."), cue(6, 6.4, "Next")]);
});

test("windows match slides and merge into segments without one-window blips", () => {
  assert.equal(windowLength(900, 15), 30);
  assert.equal(windowLength(900, 0), 60);
  const cues = [cue(0, 14, "a"), cue(15, 29, "b"), cue(30, 44, "c")];
  const windows = makeWindows(cues, 10);
  assert.deepEqual(
    windows.map((w) => [w.start, w.end]),
    [
      [0, 15],
      [15, 30],
      [30, 44],
    ],
  );
  const slides = [{ page: 1 }, { page: 2 }];
  const answers = [1, 2, 1].map((page, i) => ({ i, page, summary: "s" + i }));
  assert.deepEqual(
    toSegments(windows, answers, slides).map((s) => [
      s.start_sec,
      s.end_sec,
      s.slide_page,
    ]),
    [[0, 44, 1]],
  );
  // A page that was never uploaded is discarded.
  assert.equal(
    toSegments(windows.slice(0, 1), [{ i: 0, page: 9 }], slides)[0].slide_page,
    null,
  );
});

test("time phrases choose a window that never passes the pause", () => {
  const at = 1903;
  assert.deepEqual(resolveWindow("What happened in the past 5 minutes?", at), {
    from: 1603,
    to: at,
    kind: "range",
  });
  assert.equal(resolveWindow("last two minutes please", at).from, 1783);
  assert.equal(resolveWindow("Why is that?", at).from, 1813);
  assert.deepEqual(resolveWindow("explain at 59:00", at).to, at);
});

const lecture = () =>
  createTimeline({
    cues: [cue(10, 15, "heard about graphs"), cue(80, 85, "future words")],
    segments: [
      {
        seq: 0,
        start_sec: 0,
        end_sec: 60,
        slide_page: 1,
        title: "Intro",
        summary: "graphs",
      },
      {
        seq: 1,
        start_sec: 60,
        end_sec: 120,
        slide_page: 2,
        title: "Secret",
        summary: "mentions the future",
      },
    ],
    slides: [
      { page: 1, body: "Slide one" },
      { page: 2, body: "Slide two" },
    ],
  });

test("the timeline finds the cues and segment at a time", () => {
  const timeline = lecture();
  assert.equal(timeline.segmentIndexAt(61), 1);
  assert.equal(timeline.cueIndexAt(5), -1);
  assert.deepEqual(
    timeline.cuesBetween(12, 80).map((c) => c.start_sec),
    [10],
  );
});

test("context holds only what the student has already heard", () => {
  const packet = buildPacket({
    timeline: lecture(),
    atSec: 30,
    question: "recap the last minute",
  });
  assert.match(packet.text, /heard about graphs/);
  assert.match(packet.text, /Slide one/);
  assert.doesNotMatch(packet.text, /future|Secret|Slide two/);
  assert.deepEqual(packet.citations, [{ atSec: 0, label: "0:00", page: 1 }]);
});

test("tools never reveal anything after the pause and record their sources", () => {
  const packet = buildPacket({
    timeline: lecture(),
    atSec: 30,
    question: "why?",
  });
  assert.match(packet.run("get_slide", { page: 2 }), /not been shown/);
  assert.doesNotMatch(
    packet.run("get_transcript", { from_sec: 0, to_sec: 500 }),
    /future/,
  );
  assert.match(
    packet.run("search_lecture", { query: "graphs" }),
    /heard about graphs/,
  );
  assert.match(
    packet.run("search_lecture", { query: "future" }),
    /has not come up/,
  );
  assert.ok(packet.citations.some((c) => c.label === "0:10"));
});

test("speech and titles still in progress at the pause are withheld", () => {
  const packet = buildPacket({
    timeline: createTimeline({
      cues: [cue(10, 20, "early words then SPOILER")],
      segments: [{ seq: 0, start_sec: 0, end_sec: 60, title: "LATER REVEAL" }],
    }),
    atSec: 11,
    question: "why?",
  });
  for (const text of [
    packet.text,
    packet.run("get_transcript", { from_sec: 0, to_sec: 11 }),
    packet.run("search_lecture", { query: "early words reveal" }),
  ])
    assert.doesNotMatch(text, /SPOILER|REVEAL/);
});

test("a retry reads every saved cue and replaces chapters in one transaction", async () => {
  const id = "00000000-0000-4000-8000-000000000001";
  const saved = Array.from({ length: 1001 }, (_, i) =>
    cue(i * 2, i * 2 + 1, "word " + i),
  );
  const writes = [];
  let deletes = 0;
  let covered = 0;
  const handler = createIngestHandler(
    {
      SUPABASE_URL: "https://lily.test",
      ELEVENLABS_API_KEY: "synthetic",
      OPENAI_API_KEY: "synthetic",
    },
    async (url, options = {}) => {
      const { pathname, searchParams, hostname } = new URL(url);
      if (hostname === "api.elevenlabs.io") assert.fail("transcribed again");
      if (hostname === "api.openai.com") {
        const request = JSON.parse(options.body);
        const { windows } = JSON.parse(request.messages[1].content);
        covered = Math.max(covered, windows.at(-1).to);
        return Response.json({
          choices: [{ message: { content: '{"windows":[]}' } }],
        });
      }
      if (pathname === "/auth/v1/user") return Response.json({ id: "prof" });
      if (pathname === "/rest/v1/lectures") return Response.json([{ id }]);
      if (options.method === "DELETE") deletes++;
      if (options.method === "POST") {
        if (pathname === "/rest/v1/rpc/replace_lecture_segments")
          writes.push(JSON.parse(options.body));
        return new Response(null, { status: 201 });
      }
      if (pathname === "/rest/v1/lecture_cues") {
        const from = Number(searchParams.get("offset"));
        return Response.json(saved.slice(from, from + 1000));
      }
      return Response.json([]);
    },
  );
  const response = await handler(
    new Request("https://lily.test/functions/v1/ingest", {
      method: "POST",
      headers: { authorization: "Bearer token", apikey: "key" },
      body: JSON.stringify({ lectureId: id }),
    }),
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).cues, 1001);
  assert.equal(covered, 2001);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].lecture, id);
  assert.ok(!deletes, "rows are never deleted outside the transaction");
});
