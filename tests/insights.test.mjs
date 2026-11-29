import assert from "node:assert/strict";
import test from "node:test";
import {
  insightEvent,
  summarize,
  supabaseInsights,
  topicOf,
} from "../supabase/functions/_shared/insights.mjs";

const lecture = "11111111-1111-4111-8111-111111111111";
const session = (n) => `00000000-0000-4000-8000-00000000000${n}`;
const row = (n, topic, at_sec, follow_up = false, question_tag = null) => ({
  session_id: session(n),
  topic,
  question_tag,
  at_sec,
  follow_up,
});

test("concepts are ranked by distinct learners, merge spelling variants and hide small groups", () => {
  const rows = [
    // One persistent learner asks five times about recursion.
    ...[1, 2, 3, 4, 5].map((i) => row(1, "Recursion", 10 * i, i > 1)),
    row(1, "Base case", 40, false, "Why recursion needs a base case"),
    row(2, "base case.", 42, false, "why recursion needs a base case"),
    row(3, "Base  case", 45, false, "Example of a missing base case"),
    row(2, "Recursion", 300),
    row(4, "Stack frames", 610),
  ];
  const summary = summarize(rows, 3);
  assert.equal(summary.withheld, false);
  assert.equal(summary.questions, rows.length);
  assert.equal(summary.learners, 4);
  assert.deepEqual(summary.topics, [
    {
      topic: "Base case",
      learners: 3,
      questions: 3,
      followUps: 0,
      typicalSec: 42,
      tags: [
        { tag: "Why recursion needs a base case", count: 2 },
        { tag: "Example of a missing base case", count: 1 },
      ],
    },
  ]);
  // Recursion has two learners and Stack frames one.
  assert.equal(summary.hiddenTopics, 2);
});

test("the timeline uses readable buckets and withholds moments with too few learners", () => {
  const rows = [
    row(1, "A", 5),
    row(2, "A", 12),
    row(3, "A", 25),
    row(1, "B", 1190),
  ];
  const { timeline } = summarize(rows, 3);
  assert.equal(timeline.bucketSec, 30);
  assert.equal(timeline.buckets.length, 40);
  assert.deepEqual(timeline.buckets[0], {
    startSec: 0,
    questions: 3,
    learners: 3,
  });
  assert.deepEqual(timeline.buckets[1], {
    startSec: 30,
    questions: null,
    learners: null,
    withheld: false,
  });
  assert.equal(timeline.buckets.at(-1).withheld, true);
});

test("a lecture with fewer learners than the threshold reveals no counts", () => {
  const summary = summarize([row(1, "A", 5), row(2, "A", 6)], 3);
  assert.equal(summary.withheld, true);
  assert.equal(summary.questions, null);
  assert.deepEqual(summary.topics, []);
});

test("only an opted-in question with valid ids and position becomes an event", () => {
  const input = {
    insights: true,
    lectureId: lecture,
    sessionId: session(1),
    atSec: 12.345,
    history: ["Student: earlier"],
  };
  assert.deepEqual(insightEvent(input, "Recursion", "Why it stops"), {
    lecture_id: lecture,
    session_id: session(1),
    at_sec: 12.3,
    topic: "Recursion",
    question_tag: "Why it stops",
    follow_up: true,
  });
  for (const invalid of [
    { insights: false },
    { insights: undefined },
    { lectureId: "../etc" },
    { sessionId: "learner@example.org" },
    { atSec: -1 },
    { atSec: Number.NaN },
  ])
    assert.equal(insightEvent({ ...input, ...invalid }, "Recursion"), null);
});

test("the topic falls back to the first drawn concept and is trimmed", () => {
  const plan = {
    steps: [
      { commands: [] },
      { commands: [{ type: "node", id: "a", text: " Merge   sort " }] },
    ],
  };
  assert.equal(topicOf(plan, undefined), "Merge sort");
  assert.equal(topicOf(plan, "x".repeat(80)), "x".repeat(60));
  assert.equal(topicOf({ steps: [{ commands: [] }] }, 7), null);
  // Cutting inside an emoji would send a lone surrogate that Postgres rejects.
  const cut = topicOf(plan, "a".repeat(59) + "\u{1F600}\u{1F600}");
  assert.equal([...cut].length, 60);
  assert.equal(cut.at(-1), "\uDE00");
});

test("the Supabase store sends the secret key server-side and pages through results", async () => {
  assert.equal(supabaseInsights({}), null);
  assert.equal(
    supabaseInsights({ SUPABASE_URL: "https://x.supabase.co" }),
    null,
  );
  const calls = [];
  const pages = [
    Array.from({ length: 1000 }, () => row(1, "A", 1)),
    [row(2, "B", 2)],
  ];
  const store = supabaseInsights(
    {
      SUPABASE_URL: "https://x.supabase.co/",
      SUPABASE_SECRET_KEY: "sb_secret_test",
    },
    async (url, options) => {
      calls.push({ url: new URL(url), options });
      return options.method === "POST"
        ? new Response(null, { status: 201 })
        : Response.json(pages.shift());
    },
  );
  await store.record({ lecture_id: lecture });
  assert.equal(calls[0].url.pathname, "/rest/v1/lecture_questions");
  assert.equal(calls[0].options.headers.apikey, "sb_secret_test");
  assert.equal(calls[0].options.headers.authorization, undefined);
  assert.equal(calls[0].options.headers.prefer, "return=minimal");
  assert.deepEqual(JSON.parse(calls[0].options.body), { lecture_id: lecture });

  const rows = await store.questions(lecture);
  assert.equal(rows.length, 1001);
  assert.equal(calls[1].url.searchParams.get("lecture_id"), "eq." + lecture);
  assert.equal(calls[2].url.searchParams.get("offset"), "1000");

  const legacy = supabaseInsights(
    {
      SUPABASE_URL: "https://x.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "eyJtest",
    },
    async (url, options) => {
      assert.equal(options.headers.authorization, "Bearer eyJtest");
      return new Response("", { status: 500 });
    },
  );
  await assert.rejects(legacy.questions(lecture), /HTTP 500/);
});
