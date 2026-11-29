import assert from "node:assert/strict";
import test from "node:test";
import {
  compareChange,
  summarize,
  summarizeCourse,
} from "../worker/web/insights-summary.mjs";

// Stand-in for the backend's HMAC-SHA256 learner keys.
const learner = (n) => String(n).padStart(64, "0");
const row = (n, topic, at_sec, follow_up = false, question_tag = null) => ({
  learner_key: learner(n),
  topic,
  question_tag,
  at_sec,
  follow_up,
});
const day = 86400000;
const now = Date.parse("2026-11-29T12:00:00Z");
const daysAgo = (days) => new Date(now - days * day).toISOString();
const span = (n, start_sec, end_sec, created_at = daysAgo(1)) => ({
  learner_key: learner(n),
  start_sec,
  end_sec,
  created_at,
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
  assert.equal(summary.topics.length, 1);
  const [topic] = summary.topics;
  assert.equal(topic.topic, "Base case");
  assert.equal(topic.learners, 3);
  assert.equal(topic.questions, 3);
  assert.equal(topic.followUps, 0);
  assert.equal(topic.typicalSec, 42);
  assert.deepEqual(topic.tags, [
    { tag: "Why recursion needs a base case", count: 2 },
    { tag: "Example of a missing base case", count: 1 },
  ]);
  // Recursion has two learners and Stack frames one.
  assert.equal(summary.hiddenTopics, 2);
});

test("the timeline uses readable buckets and withholds moments with too few learners", () => {
  const rows = [
    row(1, "A", 5, false, "Tag one"),
    row(2, "A", 12, false, "tag one"),
    row(3, "A", 25),
    row(1, "B", 1190),
  ];
  const { timeline, normalized } = summarize(rows, 3);
  assert.equal(normalized, false);
  assert.equal(timeline.bucketSec, 30);
  assert.equal(timeline.buckets.length, 40);
  assert.deepEqual(timeline.buckets[0], {
    startSec: 0,
    questions: 3,
    learners: 3,
    tags: [{ tag: "Tag one", count: 2 }],
    category: null,
  });
  assert.equal(timeline.lastSec, 1190);
  assert.equal(timeline.endsAt, "question");
  // A moment one learner asked about looks exactly like an empty one.
  assert.deepEqual(timeline.buckets[1], {
    startSec: 30,
    questions: null,
    learners: null,
  });
  assert.deepEqual(timeline.buckets.at(-1), {
    startSec: 1170,
    questions: null,
    learners: null,
  });
  assert.equal(timeline.hiddenMoments, true);
  const together = [1, 2, 3].map((n) => row(n, "A", 5 + n));
  assert.equal(summarize(together, 3).timeline.hiddenMoments, false);
});

test("one learner reopening a lecture counts once, so they cannot pass the threshold alone", () => {
  // The same learner key on every opening: three questions, one learner.
  const rows = [10, 20, 30].map((at) => row(1, "Recursion", at));
  const summary = summarize(
    [...rows, row(2, "Other", 5), row(3, "Other", 6)],
    3,
  );
  assert.equal(summary.learners, 3);
  assert.deepEqual(summary.topics, []);
  assert.equal(summary.hiddenTopics, 2);
});

test("lectures with very many questions do not overflow the call stack", () => {
  const rows = Array.from({ length: 200000 }, (_, i) =>
    row(i % 5, "A", i % 3600),
  );
  const summary = summarize(rows, 3);
  assert.equal(summary.timeline.lastSec, 3599);
  assert.equal(summary.questions, 200000);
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

test("a concept is flagged when many of its learners asked again, not when one learner did", () => {
  const rows = [
    // Relaxation: 2 of 4 learners asked again.
    row(1, "Relaxation", 10),
    row(1, "Relaxation", 11, true),
    row(2, "Relaxation", 12),
    row(2, "Relaxation", 13, true),
    row(3, "Relaxation", 14),
    row(4, "Relaxation", 15),
    // Heaps: one learner asked again four times.
    row(1, "Heaps", 100),
    ...[1, 2, 3, 4].map((i) => row(2, "Heaps", 100 + i, true)),
    row(3, "Heaps", 106),
    row(5, "Heaps", 107),
  ];
  const topics = Object.fromEntries(
    summarize(rows, 3).topics.map((t) => [t.topic, t]),
  );
  assert.equal(topics.Relaxation.followUpLearners, 2);
  assert.equal(topics.Relaxation.stuck, true);
  assert.equal(topics.Heaps.followUps, 4);
  assert.equal(topics.Heaps.followUpLearners, 1);
  assert.equal(topics.Heaps.stuck, false);
});

test("the heatmap uses at most eight columns and withholds thin cells", () => {
  const rows = [
    // Relaxation early (3 learners) and late (2 learners, hidden).
    row(1, "Relaxation", 30),
    row(2, "Relaxation", 40),
    row(3, "Relaxation", 50),
    row(1, "Relaxation", 2900),
    row(2, "Relaxation", 2950),
    row(4, "Heaps", 3000),
  ];
  const { heatmap } = summarize(rows, 3);
  assert.equal(heatmap.binSec, 600);
  assert.equal(heatmap.bins.length, 6);
  // The late cell with two learners looks the same as the empty ones.
  assert.deepEqual(heatmap.rows, [
    {
      topic: "Relaxation",
      cells: [
        { learners: 3 },
        { learners: null },
        { learners: null },
        { learners: null },
        { learners: null },
        { learners: null },
      ],
    },
  ]);
  assert.equal(heatmap.hiddenCells, true);
});

test("watch spans turn counts into shares of the learners still watching", () => {
  const rows = [
    row(1, "A", 10),
    row(2, "A", 12),
    row(3, "A", 15),
    row(4, "B", 75),
  ];
  // Six learners watched the first minute, three kept watching past it.
  const spans = [
    ...[1, 2, 3, 4, 5, 6].map((n) => span(n, 0, 60)),
    ...[1, 4, 5].map((n) => span(n, 60, 120)),
  ];
  const summary = summarize(rows, 3, { spans });
  assert.equal(summary.normalized, true);
  assert.equal(summary.viewers, 6);
  const { buckets } = summary.timeline;
  assert.equal(summary.timeline.bucketSec, 10);
  assert.equal(summary.timeline.endsAt, "playback");
  // 10–20 s: three of the six watching asked.
  assert.equal(buckets[1].viewers, 6);
  assert.equal(buckets[1].share, 0.5);
  // 0–10 s, nobody asked; 70–80 s, one learner asked. Both look the same.
  const empty = { questions: null, learners: null, share: null };
  assert.deepEqual(buckets[0], { startSec: 0, viewers: 6, ...empty });
  assert.deepEqual(buckets[7], { startSec: 70, viewers: 3, ...empty });
  // 80–90 s: only three still watching.
  assert.equal(buckets[8].viewers, 3);
});

test("shares need enough watching learners to be shown", () => {
  const rows = [1, 2, 3].map((n) => row(n, "A", 10));
  const summary = summarize(rows, 3, {
    spans: [span(1, 0, 60), span(2, 0, 60)],
  });
  assert.equal(summary.normalized, false);
  assert.equal(summary.timeline.buckets[0].share, undefined);
});

test("new questions since the last visit are counted, but only from enough learners", () => {
  const fresh = (n, topic) => ({
    ...row(n, topic, 10),
    created_at: daysAgo(1),
  });
  const old = (n, topic) => ({ ...row(n, topic, 10), created_at: daysAgo(10) });
  const rows = [
    old(1, "A"),
    old(2, "A"),
    fresh(3, "A"),
    fresh(4, "A"),
    fresh(5, "A"),
    fresh(5, "B"),
  ];
  const since = daysAgo(3);
  const summary = summarize(rows, 3, { since, now });
  assert.deepEqual(summary.fresh, { questions: 4, learners: 3, since });
  assert.equal(summary.topics[0].fresh, true);
  // Two new learners look the same as none.
  const quiet = summarize(rows.slice(0, 4), 3, { since, now });
  assert.deepEqual(quiet.fresh, { questions: null, learners: null, since });
  const later = daysAgo(0.5);
  const none = summarize(rows.slice(0, 3), 3, { since: later, now });
  assert.deepEqual(none.fresh, {
    questions: null,
    learners: null,
    since: later,
  });
  assert.equal(summarize(rows, 3, { now }).fresh, null);
});

test("the trend uses days for recent lectures and hides thin periods like empty ones", () => {
  const at = (n, days) => ({ ...row(n, "A", 10), created_at: daysAgo(days) });
  const rows = [at(1, 5), at(2, 5), at(3, 5), at(4, 2)];
  const { trend, topics } = summarize(rows, 3, { now });
  assert.equal(trend.stepDays, 1);
  assert.equal(trend.starts.length, 6);
  assert.deepEqual(trend.overall[0], { learners: 3 });
  // Day 3 had one learner, day 2 none: both look the same.
  assert.deepEqual(trend.overall[3], { learners: null });
  assert.deepEqual(trend.overall[2], { learners: null });
  assert.equal(trend.hiddenPeriods, true);
  assert.deepEqual(topics[0].trend, trend.overall);
  const long = summarize([...rows, at(5, 60)], 3, { now });
  assert.equal(long.trend.stepDays, 7);
});

test("a logged change compares learners near its moment before and after", () => {
  const at = (n, sec, days) => ({
    ...row(n, "A", sec),
    created_at: daysAgo(days),
  });
  const rows = [
    // Before the change, four learners asked near 12:50 and one far away.
    at(1, 770, 9),
    at(2, 760, 8),
    at(3, 780, 8),
    at(4, 700, 7),
    at(5, 2000, 7),
    // After it, one learner asked near it.
    at(6, 775, 2),
  ];
  const change = { changed_at: daysAgo(5), at_sec: 770 };
  const result = compareChange(rows, change, 3, { now });
  assert.equal(Math.round(result.afterDays), 5);
  assert.deepEqual(result.before, { learners: 4 });
  // One learner afterwards looks the same as none.
  assert.deepEqual(result.after, { learners: null });
  // Without a moment, the whole lecture counts.
  const whole = compareChange(rows, { changed_at: daysAgo(5) }, 3, { now });
  assert.deepEqual(whole.before, { learners: 5 });
  // With playback, a share appears only beside a shown count.
  const spans = [1, 2, 3, 4, 6, 7, 8].map((n) =>
    span(n, 700, 800, daysAgo(n === 6 || n > 6 ? 2 : 8)),
  );
  const shared = compareChange(rows, change, 3, { spans, now });
  assert.deepEqual(shared.before, { learners: 4, viewers: 4, share: 1 });
  assert.deepEqual(shared.after, { learners: null });
});

test("the course overview ranks lectures and finds concepts that recur in several lectures", () => {
  const lectures = [
    { id: "w1", title: "Week 1" },
    { id: "w2", title: "Week 2" },
    { id: "w3", title: "Week 3" },
  ];
  const at = (lecture, n, topic) => ({
    ...row(n, topic, 10),
    lecture_id: lecture,
  });
  const rows = [
    ...[1, 2, 3].map((n) => at("w1", n, "Big-O notation")),
    ...[4, 5, 6, 7].map((n) => at("w2", n, "big-O notation.")),
    at("w2", 4, "Heaps"),
    at("w2", 5, "Heaps"),
    ...[8, 9].map((n) => at("w3", n, "Big-O notation")),
  ];
  const spans = [1, 2, 3, 4, 5, 6].map((n) => ({
    ...span(n, 0, 60),
    lecture_id: "w1",
  }));
  const course = summarizeCourse(lectures, rows, 3, { spans });
  assert.deepEqual(
    course.lectures.map((l) => [l.id, l.learners, l.perLearner, l.askedShare]),
    [
      ["w1", 3, 1, 0.5],
      ["w2", 4, 1.5, null],
      ["w3", null, null, null],
    ],
  );
  // Week 3 had two learners: no flag sets it apart from a lecture nobody asked about.
  assert.equal("withheld" in course.lectures[2], false);
  assert.deepEqual(course.recurring, [
    {
      topic: "Big-O notation",
      learners: 7,
      lectures: [
        { id: "w1", title: "Week 1", learners: 3 },
        { id: "w2", title: "Week 2", learners: 4 },
      ],
    },
  ]);
});

const asked = (
  n,
  at_sec,
  category,
  question_tag = null,
  follow_up = false,
) => ({
  ...row(n, "Relaxation", at_sec, follow_up, question_tag),
  category,
});

test("categories are counted by learners and thin or missing ones are left out", () => {
  const rows = [
    ...[1, 2, 3, 4].map((n) => asked(n, 770, "why")),
    asked(1, 780, "why", null, true),
    ...[5, 6, 7].map((n) => asked(n, 2210, "definition")),
    ...[8, 9].map((n) => asked(n, 300, "notation")),
    // Recorded before categories existed.
    row(10, "Relaxation", 775),
  ];
  const summary = summarize(rows, 3);
  assert.deepEqual(summary.categories, [
    { category: "why", label: "Why", learners: 4, questions: 5 },
    { category: "definition", label: "Definition", learners: 3, questions: 3 },
  ]);
  assert.equal(summary.hiddenCategories, 1);
  const { bucketSec, buckets } = summary.timeline;
  const at = (sec) => buckets[Math.floor(sec / bucketSec)];
  assert.equal(at(770).category, "why");
  // Two learners: the moment and its category look like no questions at all.
  assert.equal(at(300).category, undefined);
});

test("a moment shows a category only when enough of its learners asked that kind", () => {
  const rows = [
    asked(1, 10, "why"),
    asked(2, 11, "how_to"),
    asked(3, 12, "example"),
  ];
  const bucket = summarize(rows, 3).timeline.buckets.find((b) => b.learners);
  assert.equal(bucket.learners, 3);
  assert.equal(bucket.category, null);
});

test("questions asked most are ranked by learners, skip follow-ups and hide thin ones", () => {
  const rows = [
    ...[1, 2, 3, 4].map((n) =>
      asked(n, 760 + n, "why", "Why relaxing lowers a distance"),
    ),
    asked(5, 770, "why", "why relaxing lowers a distance."),
    ...[1, 2, 3].map((n) => asked(n, 790, "why", "Asked again", true)),
    ...[6, 7, 8].map((n) =>
      asked(n, 2210, "definition", "What decrease-key means"),
    ),
    ...[1, 2].map((n) => asked(n, 300, "how_to", "How to store weights")),
  ];
  const summary = summarize(rows, 3);
  assert.deepEqual(summary.asked, [
    {
      tag: "Why relaxing lowers a distance",
      learners: 5,
      questions: 5,
      typicalSec: 763,
      category: "why",
    },
    {
      tag: "What decrease-key means",
      learners: 3,
      questions: 3,
      typicalSec: 2210,
      category: "definition",
    },
  ]);
  assert.equal(summary.hiddenAsked, 1);
});

test("viewer share uses only learners with observed playback in that moment", () => {
  const rows = [1, 2, 3, 4, 5].map((n) => row(n, "A", 100));
  const spans = [1, 2, 3, 6].map((n) => span(n, 0, 110));
  const bucket = summarize(rows, 3, { spans }).timeline.buckets.find(
    (moment) => moment.learners,
  );
  assert.equal(bucket.learners, 5);
  assert.equal(bucket.viewers, 4);
  assert.equal(bucket.share, 0.75);
});

test("where students left counts each learner's last watched moment, not the end", () => {
  const rows = [1, 2, 3].map((n) => row(n, "A", 100));
  const spans = [
    // Four learners stop between 1:00 and 2:00; one of them came back later.
    ...[1, 2, 3, 4].map((n) => span(n, 0, 100 + n)),
    span(4, 300, 600),
    // Two stop at 4:00, too few to show.
    ...[5, 6].map((n) => span(n, 0, 250)),
    // Three watch to the end.
    ...[7, 8, 9].map((n) => span(n, 0, 600)),
  ];
  const summary = summarize(rows, 3, { spans });
  assert.equal(summary.timeline.bucketSec, 30);
  assert.deepEqual(
    summary.left.map(({ startSec, left, viewers }) => ({
      startSec,
      left,
      viewers,
    })),
    [{ startSec: 90, left: 3, viewers: 9 }],
  );
  assert.equal(summary.hiddenLeft, true);
});
