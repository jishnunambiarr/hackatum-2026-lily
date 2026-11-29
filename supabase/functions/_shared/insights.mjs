// Question insights: which concepts learners asked Lily to explain in a library lecture.
// Events are stored in Supabase (see supabase/migrations) through its REST API.

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const page = 1000;
const maxRows = 50000;
export const table = "lecture_questions";

function cleanText(value, limit) {
  if (typeof value !== "string") return null;
  // Cut by characters, not UTF-16 units: a split emoji is invalid JSON for Postgres
  // and matches char_length in the table's check constraints.
  const text = Array.from(value.replace(/\s+/g, " ").trim())
    .slice(0, limit)
    .join("")
    .trim();
  return text || null;
}
export const cleanTopic = (value) => cleanText(value, 60);
// A short neutral summary of what the learner wanted to know, e.g. "Why relaxation lowers a distance".
export const cleanTag = (value) => cleanText(value, 80);
const tagsShown = 3;

// Prefer the model's topic label and fall back to the first concept it drew.
export function topicOf(plan, topic) {
  const firstNode = plan.steps
    .flatMap((step) => step.commands)
    .find((command) => command.type === "node");
  return cleanTopic(topic) ?? cleanTopic(firstNode?.text);
}

// The event a learner opted into for this question, or null when nothing may be stored.
export function insightEvent(input, topic, questionTag = null) {
  if (input.insights !== true) return null;
  const { lectureId, sessionId, atSec } = input;
  if (
    !uuid.test(lectureId) ||
    !uuid.test(sessionId) ||
    !Number.isFinite(atSec) ||
    atSec < 0 ||
    atSec > 86400
  )
    return null;
  return {
    lecture_id: lectureId,
    session_id: sessionId,
    at_sec: Math.round(atSec * 10) / 10,
    topic,
    question_tag: questionTag,
    follow_up: input.history.length > 0,
  };
}

export function supabaseInsights(env, fetchImpl = fetch) {
  const base = (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL)
    ?.trim()
    .replace(/\/+$/, "");
  const key = (
    env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY
  )?.trim();
  if (!base || !key) return null;
  // New sb_secret_ keys go in apikey only; legacy service_role JWTs also need Authorization.
  const headers = {
    apikey: key,
    ...(key.startsWith("eyJ") ? { authorization: `Bearer ${key}` } : {}),
  };
  const endpoint = `${base}/rest/v1/${table}`;
  return {
    async record(event, signal) {
      const response = await fetchImpl(endpoint, {
        method: "POST",
        signal,
        headers: {
          ...headers,
          "content-type": "application/json",
          prefer: "return=minimal",
        },
        body: JSON.stringify(event),
      });
      if (!response.ok)
        throw new Error(`Supabase insert returned HTTP ${response.status}`);
    },
    async questions(lectureId, signal) {
      const rows = [];
      for (let offset = 0; offset < maxRows; offset += page) {
        const query = new URLSearchParams({
          select: "session_id,at_sec,topic,question_tag,follow_up",
          lecture_id: `eq.${lectureId}`,
          order: "id.asc",
          limit: String(page),
          offset: String(offset),
        });
        const response = await fetchImpl(`${endpoint}?${query}`, {
          signal,
          headers,
        });
        if (!response.ok)
          throw new Error(`Supabase query returned HTTP ${response.status}`);
        const batch = await response.json();
        rows.push(...batch);
        if (batch.length < page) break;
      }
      return rows;
    },
  };
}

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
