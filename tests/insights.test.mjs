import assert from "node:assert/strict";
import test from "node:test";
import { summarize } from "../worker/web/insights-summary.mjs";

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

test("numeric at_sec values from PostgREST strings are handled", () => {
  const rows = [1, 2, 3].map((n) => row(n, "A", "61.5"));
  const summary = summarize(rows, 3);
  assert.equal(summary.topics[0].typicalSec, 61.5);
  assert.equal(summary.timeline.buckets.length, 7);
});
