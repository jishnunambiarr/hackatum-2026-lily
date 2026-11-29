// Turns the lecture_questions rows of one lecture into the dashboard summary.
// Groups with fewer than minLearners distinct learners are withheld so no single
// learner can be singled out on screen. A withheld group looks exactly like an
// empty one; only aggregate flags say that something is hidden. Each row's
// learner_key is a stable pseudonym for one learner in one lecture.

const tagsShown = 3;
const bucketTagsShown = 2;
const heatmapMaxBins = 8;
const day = 86400000;
// A concept is flagged when at least this share of its learners asked again.
export const stuckShare = 1 / 3;
const askedShown = 8;
const leftShown = 3;

// What kind of help a question asked for, as recorded in lecture_questions.category.
export const categoryLabels = {
  explanation: "Explanation",
  why: "Why",
  how_to: "How to",
  example: "Example",
  definition: "Definition",
  prerequisite: "Prerequisite",
  notation: "Notation",
  other: "Other",
};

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

const time = (value) => (value ? Date.parse(value) : NaN);

// Reveal a count of distinct learners only when it meets the threshold. Below it,
// one or two learners look the same as none.
const shown = (learners, minLearners) =>
  learners.size >= minLearners
    ? { learners: learners.size }
    : { learners: null };
// Whether any group was hidden, without saying which.
const hiddenIn = (sets, minLearners) =>
  sets.some((set) => set.size > 0 && set.size < minLearners);

function topTags(rows, limit) {
  const tags = new Map();
  for (const row of rows) {
    if (!row.question_tag) continue;
    const key = topicKey(row.question_tag);
    const tag = tags.get(key) ?? { tag: row.question_tag, count: 0 };
    tag.count++;
    tags.set(key, tag);
  }
  return [...tags.values()].sort((a, b) => b.count - a.count).slice(0, limit);
}

// Categories asked by at least minLearners distinct learners, most learners first.
// Rows recorded before categories existed have none and are left out.
function categoriesOf(rows, minLearners) {
  const groups = new Map();
  for (const row of rows) {
    if (!categoryLabels[row.category]) continue;
    const group = groups.get(row.category) ?? {
      learners: new Set(),
      questions: 0,
    };
    group.learners.add(row.learner_key);
    group.questions++;
    groups.set(row.category, group);
  }
  const all = [...groups].map(([category, group]) => ({
    category,
    label: categoryLabels[category],
    learners: group.learners.size,
    questions: group.questions,
  }));
  return {
    shown: all
      .filter((c) => c.learners >= minLearners)
      .sort(
        (a, b) =>
          b.learners - a.learners ||
          b.questions - a.questions ||
          a.label.localeCompare(b.label),
      ),
    hidden: all.filter((c) => c.learners < minLearners).length,
  };
}
// The category most learners asked within a group, if enough learners share it.
const mainCategory = (rows, minLearners) =>
  categoriesOf(rows, minLearners).shown[0]?.category ?? null;

// Distinct learners whose playback overlapped [startSec, endSec).
function viewersBetween(spans, startSec, endSec) {
  const learners = new Set();
  for (const span of spans)
    if (Number(span.start_sec) < endSec && Number(span.end_sec) > startSec)
      learners.add(span.learner_key);
  return learners;
}

// Calendar periods for the trend: days for a few weeks, then weeks, then months.
function periods(rows, now) {
  const times = rows.map((row) => time(row.created_at)).filter(Number.isFinite);
  if (!times.length) return { stepDays: 0, starts: [] };
  const first = Math.floor(Math.min(...times) / day) * day;
  const spanDays = (now - first) / day;
  const stepDays = spanDays <= 21 ? 1 : spanDays <= 182 ? 7 : 30;
  const starts = [];
  for (let start = first; start <= now; start += stepDays * day)
    starts.push(start);
  return { stepDays, starts };
}

function trendSets(rows, { stepDays, starts }) {
  const cells = starts.map(() => new Set());
  for (const row of rows) {
    const at = time(row.created_at);
    if (!Number.isFinite(at) || !starts.length) continue;
    const index = Math.floor((at - starts[0]) / (stepDays * day));
    cells[Math.min(Math.max(index, 0), cells.length - 1)].add(row.learner_key);
  }
  return cells;
}
const trendOf = (rows, span, minLearners) =>
  trendSets(rows, span).map((set) => shown(set, minLearners));

// Aggregate stored questions. Groups with fewer than minLearners distinct learners are withheld,
// so an instructor cannot single out one learner's questions.
//   spans: lecture_watch_spans rows, to turn counts into shares of viewers.
//   since: when the viewer last opened these insights, to flag what is new.
export function summarize(
  rows,
  minLearners = 3,
  { spans = [], since = null, now = Date.now() } = {},
) {
  const learners = new Set(rows.map((row) => row.learner_key)).size;
  const viewerSessions = new Set(spans.map((span) => span.learner_key));
  const summary = {
    minLearners,
    withheld: learners < minLearners,
    questions: null,
    learners: null,
    // Shares of viewers are only meaningful once enough learners reported playback.
    normalized: viewerSessions.size >= minLearners,
    viewers: viewerSessions.size >= minLearners ? viewerSessions.size : null,
    topics: [],
    hiddenTopics: 0,
    categories: [],
    hiddenCategories: 0,
    // Question summaries asked by the most learners, follow-ups left out.
    asked: [],
    hiddenAsked: 0,
    // Moments where the most learners stopped watching for good.
    left: [],
    hiddenLeft: false,
    timeline: {
      bucketSec: 0,
      lastSec: 0,
      endsAt: "question",
      hiddenMoments: false,
      buckets: [],
    },
    heatmap: { binSec: 0, bins: [], rows: [], hiddenCells: false },
    trend: { stepDays: 0, starts: [], overall: [], hiddenPeriods: false },
    fresh: null,
  };
  if (summary.withheld) return summary;
  summary.questions = rows.length;
  summary.learners = learners;

  const sinceTime = time(since);
  const isFresh = (row) =>
    Number.isFinite(sinceTime) && time(row.created_at) > sinceTime;
  if (Number.isFinite(sinceTime)) {
    const fresh = rows.filter(isFresh);
    const learners = new Set(fresh.map((row) => row.learner_key));
    summary.fresh =
      learners.size >= minLearners
        ? { questions: fresh.length, learners: learners.size, since }
        : { questions: null, learners: null, since };
  }

  const categories = categoriesOf(rows, minLearners);
  summary.categories = categories.shown;
  summary.hiddenCategories = categories.hidden;

  const span = periods(rows, now);
  const overallSets = trendSets(rows, span);
  summary.trend = {
    ...span,
    overall: overallSets.map((set) => shown(set, minLearners)),
    hiddenPeriods: hiddenIn(overallSets, minLearners),
  };

  const groups = new Map();
  for (const row of rows) {
    const key = topicKey(row.topic);
    if (!groups.has(key))
      groups.set(key, {
        key,
        labels: new Map(),
        rows: [],
        learners: new Set(),
        followUpKeys: new Set(),
        freshLearners: new Set(),
        followUps: 0,
      });
    const group = groups.get(key);
    if (row.topic)
      group.labels.set(row.topic, (group.labels.get(row.topic) ?? 0) + 1);
    group.rows.push(row);
    group.learners.add(row.learner_key);
    if (row.follow_up) {
      group.followUps++;
      group.followUpKeys.add(row.learner_key);
    }
    if (isFresh(row)) group.freshLearners.add(row.learner_key);
  }
  const shownGroups = [];
  for (const group of groups.values()) {
    if (group.learners.size < minLearners) {
      summary.hiddenTopics++;
      continue;
    }
    shownGroups.push(group);
    // Show the most common spelling of a topic.
    const label = [...group.labels].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const followUpLearners = group.followUpKeys.size;
    summary.topics.push({
      key: group.key,
      topic: label,
      learners: group.learners.size,
      questions: group.rows.length,
      followUps: group.followUps,
      // Learners who asked again about the same frame: the explanation did not land.
      followUpLearners,
      stuck:
        followUpLearners >= 2 &&
        followUpLearners / group.learners.size >= stuckShare,
      typicalSec: median(group.rows.map((row) => Number(row.at_sec))),
      // What learners wanted to know about this concept, most common first.
      tags: topTags(group.rows, tagsShown),
      fresh: group.freshLearners.size >= minLearners,
      trend: trendOf(group.rows, span, minLearners),
    });
  }
  // Rank by distinct learners so one persistent learner cannot dominate the list.
  const rank = (a, b) =>
    b.learners - a.learners ||
    b.questions - a.questions ||
    (a.topic ?? "").localeCompare(b.topic ?? "");
  summary.topics.sort(rank);

  // Reduces, not Math.max(...rows), which overflows the call stack on huge lectures.
  const lastQuestion = rows.reduce(
    (last, row) => Math.max(last, Number(row.at_sec)),
    0,
  );
  const lastWatched = spans.reduce(
    (last, span) => Math.max(last, Number(span.end_sec) - 0.1),
    0,
  );
  const lastSec = Math.max(lastQuestion, lastWatched);
  const bucketSec =
    [10, 30, 60, 120, 300, 600].find((size) => lastSec / size < 40) ?? 900;
  const buckets = Array.from(
    { length: Math.floor(lastSec / bucketSec) + 1 },
    (_, i) => ({ startSec: i * bucketSec, learners: new Set(), rows: [] }),
  );
  for (const row of rows) {
    const bucket = buckets[Math.floor(Number(row.at_sec) / bucketSec)];
    bucket.learners.add(row.learner_key);
    bucket.rows.push(row);
  }
  summary.timeline = {
    bucketSec,
    lastSec,
    // The timeline ends at the last question or the last reported playback, not the video's end.
    endsAt: lastWatched > lastQuestion ? "playback" : "question",
    hiddenMoments: hiddenIn(
      buckets.map((bucket) => bucket.learners),
      minLearners,
    ),
    // A moment with too few learners looks exactly like one without questions.
    buckets: buckets.map(({ startSec, learners, rows: inBucket }) => {
      const bucket =
        learners.size >= minLearners
          ? {
              startSec,
              questions: inBucket.length,
              learners: learners.size,
              tags: topTags(inBucket, bucketTagsShown),
              category: mainCategory(inBucket, minLearners),
            }
          : { startSec, questions: null, learners: null };
      if (summary.normalized) {
        const viewers = viewersBetween(spans, startSec, startSec + bucketSec);
        bucket.viewers = viewers.size >= minLearners ? viewers.size : null;
        // Share of the learners still watching who asked. Only beside a shown count:
        // a share of 0 would otherwise set empty moments apart from hidden ones.
        bucket.share =
          bucket.viewers && bucket.learners
            ? bucket.learners / bucket.viewers
            : null;
      }
      return bucket;
    }),
  };

  // Concepts across the lecture, in a few coarse columns so cells keep enough learners.
  const binSec =
    [60, 120, 300, 600, 900, 1200, 1800, 3600, 7200].find(
      (size) => Math.floor(lastSec / size) + 1 <= heatmapMaxBins,
    ) ?? 14400;
  const binCount = Math.floor(lastSec / binSec) + 1;
  let hiddenCells = false;
  summary.heatmap = {
    binSec,
    bins: Array.from({ length: binCount }, (_, i) => i * binSec),
    rows: shownGroups
      .map((group) => {
        const cells = Array.from({ length: binCount }, () => new Set());
        for (const row of group.rows)
          cells[Math.floor(Number(row.at_sec) / binSec)].add(row.learner_key);
        hiddenCells ||= hiddenIn(cells, minLearners);
        const topic = summary.topics.find((t) => t.key === group.key);
        return {
          topic: topic.topic,
          learners: topic.learners,
          questions: topic.questions,
          cells: cells.map((set) => shown(set, minLearners)),
        };
      })
      .sort(rank)
      .map(({ topic, cells }) => ({ topic, cells })),
  };
  summary.heatmap.hiddenCells = hiddenCells;

  // Most asked question summaries across the lecture. A follow-up repeats the
  // same frame, so only first questions count.
  const asked = new Map();
  for (const row of rows) {
    if (!row.question_tag || row.follow_up) continue;
    const key = topicKey(row.question_tag);
    const group = asked.get(key) ?? {
      labels: new Map(),
      rows: [],
      learners: new Set(),
    };
    group.labels.set(
      row.question_tag,
      (group.labels.get(row.question_tag) ?? 0) + 1,
    );
    group.rows.push(row);
    group.learners.add(row.learner_key);
    asked.set(key, group);
  }
  const askedGroups = [...asked.values()];
  summary.hiddenAsked = askedGroups.filter(
    (group) => group.learners.size < minLearners,
  ).length;
  summary.asked = askedGroups
    .filter((group) => group.learners.size >= minLearners)
    .map((group) => ({
      tag: [...group.labels].sort((a, b) => b[1] - a[1])[0][0],
      learners: group.learners.size,
      questions: group.rows.length,
      typicalSec: median(group.rows.map((row) => Number(row.at_sec))),
      category: mainCategory(group.rows, minLearners),
    }))
    .sort(
      (a, b) =>
        b.learners - a.learners ||
        b.questions - a.questions ||
        a.tag.localeCompare(b.tag),
    )
    .slice(0, askedShown);

  Object.assign(summary, leftAt(spans, summary.timeline, minLearners));
  return summary;
}

// Where learners stopped watching for good: the moment holding each learner's
// last watched second, leaving out those who reached the last moment. A moment
// is shown only when at least minLearners left there.
function leftAt(spans, { bucketSec, buckets }, minLearners) {
  if (!bucketSec || !buckets.length) return { left: [], hiddenLeft: false };
  const lastByLearner = new Map();
  for (const span of spans)
    lastByLearner.set(
      span.learner_key,
      Math.max(lastByLearner.get(span.learner_key) ?? 0, Number(span.end_sec)),
    );
  const leavers = buckets.map(() => new Set());
  for (const [learner, endSec] of lastByLearner) {
    const index = Math.floor((endSec - 0.1) / bucketSec);
    if (index >= 0 && index < buckets.length - 1) leavers[index].add(learner);
  }
  const left = [];
  leavers.forEach((learners, i) => {
    if (learners.size < minLearners) return;
    const startSec = i * bucketSec;
    const viewers = viewersBetween(spans, startSec, startSec + bucketSec).size;
    left.push({
      startSec,
      left: learners.size,
      viewers,
      share: learners.size / viewers,
      tags: buckets[i].tags ?? [],
      category: buckets[i].category ?? null,
    });
  });
  left.sort((a, b) => b.left - a.left || a.startSec - b.startSec);
  return {
    left: left.slice(0, leftShown),
    hiddenLeft: hiddenIn(leavers, minLearners),
  };
}

// Did a change help? Compares learners asking before and after it, near its
// moment in the video when it has one. Windows run windowDays either side.
export function compareChange(
  rows,
  change,
  minLearners = 3,
  { spans = [], windowDays = 14, windowSec = 120, now = Date.now() } = {},
) {
  const at = time(change.changed_at);
  const near = (row) =>
    change.at_sec == null ||
    Math.abs(Number(row.at_sec) - Number(change.at_sec)) <= windowSec;
  const nearSpan = (s) =>
    change.at_sec == null ||
    (Number(s.start_sec) <= Number(change.at_sec) + windowSec &&
      Number(s.end_sec) >= Number(change.at_sec) - windowSec);
  const afterDays = Math.max(0, Math.min(windowDays, (now - at) / day));
  const side = (from, to) => {
    const inside = (item) => {
      const t = time(item.created_at);
      return t >= from && t < to;
    };
    const asked = new Set(
      rows.filter((r) => near(r) && inside(r)).map((r) => r.learner_key),
    );
    const watched = new Set(
      spans.filter((s) => nearSpan(s) && inside(s)).map((s) => s.learner_key),
    );
    const result = shown(asked, minLearners);
    // A share of viewers only beside a shown count, so it reveals nothing more.
    if (watched.size >= minLearners && result.learners) {
      result.viewers = watched.size;
      result.share = result.learners / watched.size;
    }
    return result;
  };
  return {
    afterDays,
    before: side(at - windowDays * day, at),
    after: side(at, at + windowDays * day),
  };
}

// Course overview across the professor's lectures: which lectures draw the most
// questions per learner, and which concepts keep coming back in several lectures.
export function summarizeCourse(
  lectures,
  rows,
  minLearners = 3,
  { spans = [] } = {},
) {
  const byLecture = new Map(
    lectures.map((lecture) => [
      lecture.id,
      { rows: [], learners: new Set(), viewers: new Set() },
    ]),
  );
  for (const row of rows) {
    const entry = byLecture.get(row.lecture_id);
    if (!entry) continue;
    entry.rows.push(row);
    entry.learners.add(row.learner_key);
  }
  for (const span of spans)
    byLecture.get(span.lecture_id)?.viewers.add(span.learner_key);

  const summaries = lectures.map((lecture) => {
    const { rows: own, learners, viewers } = byLecture.get(lecture.id);
    const enough = learners.size >= minLearners;
    const watched = viewers.size >= minLearners;
    return {
      id: lecture.id,
      title: lecture.title,
      learners: enough ? learners.size : null,
      questions: enough ? own.length : null,
      perLearner: enough ? own.length / learners.size : null,
      viewers: watched ? viewers.size : null,
      // Only beside a shown count, so a lecture nobody asked about looks like one with few.
      askedShare: watched && enough ? learners.size / viewers.size : null,
    };
  });
  summaries.sort(
    (a, b) =>
      (b.askedShare ?? -1) - (a.askedShare ?? -1) ||
      (b.perLearner ?? -1) - (a.perLearner ?? -1) ||
      (b.learners ?? -1) - (a.learners ?? -1) ||
      a.title.localeCompare(b.title),
  );

  // concept -> lecture -> learners; a lecture counts once enough learners asked there.
  const concepts = new Map();
  for (const row of rows) {
    const key = topicKey(row.topic);
    if (!key || !byLecture.has(row.lecture_id)) continue;
    if (!concepts.has(key))
      concepts.set(key, { labels: new Map(), lectures: new Map() });
    const concept = concepts.get(key);
    concept.labels.set(row.topic, (concept.labels.get(row.topic) ?? 0) + 1);
    if (!concept.lectures.has(row.lecture_id))
      concept.lectures.set(row.lecture_id, new Set());
    concept.lectures.get(row.lecture_id).add(row.learner_key);
  }
  const titles = new Map(lectures.map((l) => [l.id, l.title]));
  const order = new Map(lectures.map((l, i) => [l.id, i]));
  const recurring = [];
  for (const concept of concepts.values()) {
    const shownLectures = [...concept.lectures]
      .filter(([, learners]) => learners.size >= minLearners)
      .map(([id, learners]) => ({
        id,
        title: titles.get(id),
        learners: learners.size,
      }))
      .sort((a, b) => order.get(a.id) - order.get(b.id));
    if (shownLectures.length < 2) continue;
    recurring.push({
      topic: [...concept.labels].sort((a, b) => b[1] - a[1])[0][0],
      lectures: shownLectures,
      learners: shownLectures.reduce((sum, l) => sum + l.learners, 0),
    });
  }
  recurring.sort(
    (a, b) =>
      b.lectures.length - a.lectures.length ||
      b.learners - a.learners ||
      a.topic.localeCompare(b.topic),
  );
  return { minLearners, lectures: summaries, recurring };
}
