// Question insights view: what learners asked Lily to explain in one lecture.
// Pulls the lecture's rows from Supabase (row-level security limits them to the
// lecture owner and admins), then summarizes and draws them.
import { summarize } from "./insights-summary.mjs";

const minLearners = 3;
const page = 1000;
const el = (id) => document.getElementById(id);
let loads = 0;

function clock(seconds) {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    rest = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${rest}` : `${m}:${rest}`;
}
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function clear() {
  for (const id of ["totals", "topics-section", "timeline-section"])
    el(id).hidden = true;
  el("topics").replaceChildren();
  el("timeline").replaceChildren();
  el("timeline-table").replaceChildren();
}

function renderTopics(summary) {
  const most = Math.max(1, ...summary.topics.map((t) => t.learners));
  for (const topic of summary.topics) {
    const item = document.createElement("li");
    const name = document.createElement("span");
    name.className = "topic";
    name.textContent = topic.topic ?? "Untagged";
    const bar = document.createElement("span");
    bar.className = "bar";
    bar.style.width = (100 * topic.learners) / most + "%";
    const detail = document.createElement("span");
    detail.className = "detail";
    detail.textContent = [
      plural(topic.learners, "learner"),
      plural(topic.questions, "question"),
      plural(topic.followUps, "follow-up"),
      "mostly around " + clock(topic.typicalSec),
    ].join(" · ");
    item.append(name, bar, detail);
    if (topic.tags?.length) {
      const tags = document.createElement("ul");
      tags.className = "tags";
      tags.setAttribute("aria-label", "What learners asked");
      for (const { tag, count } of topic.tags) {
        const chip = document.createElement("li");
        chip.textContent = count > 1 ? `${tag} ×${count}` : tag;
        tags.append(chip);
      }
      item.append(tags);
    }
    el("topics").append(item);
  }
  if (!summary.topics.length) {
    const item = document.createElement("li");
    item.textContent = "No concept has enough learners to show yet.";
    el("topics").append(item);
  }
  el("hidden-topics").hidden = !summary.hiddenTopics;
  el("hidden-topics").textContent =
    `${plural(summary.hiddenTopics, "further concept")} asked by fewer than ` +
    `${plural(summary.minLearners, "learner")} ${summary.hiddenTopics === 1 ? "is" : "are"} hidden.`;
  el("topics-section").hidden = false;
}

function renderTimeline(summary) {
  const { bucketSec, buckets } = summary.timeline;
  const most = Math.max(1, ...buckets.map((b) => b.questions ?? 0));
  const peaks = buckets
    .filter((b) => b.questions)
    .sort((a, b) => b.questions - a.questions)
    .slice(0, 3);
  for (const bucket of buckets) {
    const range = `${clock(bucket.startSec)}–${clock(bucket.startSec + bucketSec)}`;
    const text = bucket.questions
      ? `${range}: ${plural(bucket.questions, "question")} from ${plural(bucket.learners, "learner")}`
      : `${range}: none to show`;
    const column = document.createElement("span");
    column.className = "column";
    column.title = text;
    const fill = document.createElement("span");
    fill.style.height = (100 * (bucket.questions ?? 0)) / most + "%";
    column.append(fill);
    el("timeline").append(column);
    const row = document.createElement("tr");
    for (const value of [
      range,
      bucket.questions ?? "–",
      bucket.learners ?? "–",
    ]) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    el("timeline-table").append(row);
  }
  el("timeline").setAttribute(
    "aria-label",
    peaks.length
      ? "Busiest moments: " +
          peaks
            .map(
              (b) =>
                `${clock(b.startSec)} (${plural(b.questions, "question")})`,
            )
            .join(", ")
      : "No moment has enough learners to show yet.",
  );
  el("timeline-note").textContent =
    `Each column covers ${clock(bucketSec)} of video. ` +
    (peaks.length
      ? "Busiest: " +
        peaks.map((b) => clock(b.startSec)).join(", ") +
        ". Hover a column for details. "
      : "") +
    (summary.timeline.hiddenMoments
      ? `Some moments are hidden because fewer than ${plural(summary.minLearners, "learner")} asked then.`
      : "");
  el("axis-start").textContent = "0:00";
  // The timeline ends at the last question, not at the end of the video.
  el("axis-end").textContent =
    "last question " + clock(summary.timeline.lastSec);
  el("timeline-section").hidden = false;
}

async function pullQuestions(client, lectureId) {
  const rows = [];
  for (let from = 0; ; from += page) {
    const { data, error } = await client
      .from("lecture_questions")
      .select("learner_key,at_sec,topic,question_tag,follow_up")
      .eq("lecture_id", lectureId)
      .order("id")
      .range(from, from + page - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < page) return rows;
  }
}

// Loads and shows the insights of one lecture. Later calls supersede earlier ones.
export async function showInsights(client, lectureId) {
  const id = ++loads;
  clear();
  el("insights-title").textContent = "Question insights";
  el("insights-status").textContent = "Loading question insights…";
  try {
    const [lecture, rows] = await Promise.all([
      client.from("lectures").select("title").eq("id", lectureId).single(),
      pullQuestions(client, lectureId),
    ]);
    if (id !== loads) return;
    const summary = summarize(rows, minLearners);
    if (lecture.data)
      el("insights-title").textContent = "Insights · " + lecture.data.title;
    if (summary.withheld) {
      el("insights-status").textContent =
        `Insights appear once at least ${plural(summary.minLearners, "learner")} ` +
        "have shared questions about this lecture.";
      return;
    }
    el("insights-status").textContent = "";
    el("totals").textContent =
      `${plural(summary.questions, "shared question")} from ${plural(summary.learners, "learner")}. ` +
      `Concepts and moments with fewer than ${plural(summary.minLearners, "learner")} are hidden.`;
    el("totals").hidden = false;
    renderTopics(summary);
    renderTimeline(summary);
  } catch (error) {
    // Raw PostgREST or network errors are for developers, not professors.
    console.error("Could not load question insights", error);
    if (id === loads)
      el("insights-status").textContent =
        "Could not load question insights. Refresh to try again.";
  }
}
