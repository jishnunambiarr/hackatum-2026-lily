// Turns the lecture_questions rows of one lecture into the dashboard summary.
// Groups with fewer than minLearners distinct sessions are withheld so no single
// learner can be singled out on screen.

const tagsShown = 3;

const topicKey = (topic) =>
  topic
    ? topic
        .toLowerCase()
        .replace(/\s+/g, " ")
        .replace(/[.!?:;,]+$/, "")
        .trim()
    : "";

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

// Aggregate stored questions. Groups with fewer than minLearners distinct sessions are withheld,
// so an instructor cannot single out one learner's questions.
export function summarize(rows, minLearners = 3) {
  const learners = new Set(rows.map((row) => row.session_id)).size;
  const summary = {
    minLearners,
    withheld: learners < minLearners,
    questions: null,
    learners: null,
    topics: [],
    hiddenTopics: 0,
    timeline: { bucketSec: 0, buckets: [] },
  };
  if (summary.withheld) return summary;
  summary.questions = rows.length;
  summary.learners = learners;

  const groups = new Map();
  for (const row of rows) {
    const key = topicKey(row.topic);
    if (!groups.has(key))
      groups.set(key, {
        labels: new Map(),
        sessions: new Set(),
        questions: 0,
        followUps: 0,
        times: [],
        tags: new Map(),
      });
    const group = groups.get(key);
    if (row.topic)
      group.labels.set(row.topic, (group.labels.get(row.topic) ?? 0) + 1);
    if (row.question_tag) {
      const tagKey = topicKey(row.question_tag);
      const tag = group.tags.get(tagKey) ?? {
        tag: row.question_tag,
        count: 0,
      };
      tag.count++;
      group.tags.set(tagKey, tag);
    }
    group.sessions.add(row.session_id);
    group.questions++;
    if (row.follow_up) group.followUps++;
    group.times.push(Number(row.at_sec));
  }
  for (const group of groups.values()) {
    if (group.sessions.size < minLearners) {
      summary.hiddenTopics++;
      continue;
    }
    // Show the most common spelling of a topic.
    const label = [...group.labels].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    summary.topics.push({
      topic: label,
      learners: group.sessions.size,
      questions: group.questions,
      followUps: group.followUps,
      typicalSec: median(group.times),
      // What learners wanted to know about this concept, most common first.
      tags: [...group.tags.values()]
        .sort((a, b) => b.count - a.count)
        .slice(0, tagsShown),
    });
  }
  // Rank by distinct learners so one persistent learner cannot dominate the list.
  summary.topics.sort(
    (a, b) =>
      b.learners - a.learners ||
      b.questions - a.questions ||
      (a.topic ?? "").localeCompare(b.topic ?? ""),
  );

  const lastSec = Math.max(...rows.map((row) => Number(row.at_sec)));
  const bucketSec =
    [10, 30, 60, 120, 300, 600].find((size) => lastSec / size < 40) ?? 900;
  const buckets = Array.from(
    { length: Math.floor(lastSec / bucketSec) + 1 },
    (_, i) => ({ startSec: i * bucketSec, sessions: new Set(), questions: 0 }),
  );
  for (const row of rows) {
    const bucket = buckets[Math.floor(Number(row.at_sec) / bucketSec)];
    bucket.sessions.add(row.session_id);
    bucket.questions++;
  }
  summary.timeline = {
    bucketSec,
    buckets: buckets.map(({ startSec, sessions, questions }) =>
      sessions.size >= minLearners
        ? { startSec, questions, learners: sessions.size }
        : {
            startSec,
            questions: null,
            learners: null,
            withheld: questions > 0,
          },
    ),
  };
  return summary;
}
