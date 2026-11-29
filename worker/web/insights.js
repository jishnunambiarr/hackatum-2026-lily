"use strict";
const el = (id) => document.getElementById(id);
const picker = el("lecture");
let request;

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
      : bucket.withheld
        ? `${range}: questions from fewer than ${plural(summary.minLearners, "learner")} (hidden)`
        : `${range}: no questions`;
    const column = document.createElement("span");
    column.className = "column" + (bucket.withheld ? " withheld" : "");
    column.title = text;
    const fill = document.createElement("span");
    fill.style.height = (100 * (bucket.questions ?? 0)) / most + "%";
    column.append(fill);
    el("timeline").append(column);
    const row = document.createElement("tr");
    for (const value of [
      range,
      bucket.questions ?? (bucket.withheld ? "hidden" : 0),
      bucket.learners ?? (bucket.withheld ? "hidden" : 0),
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
        ". Hover a column for details."
      : "Hatched columns had questions from too few learners to show.");
  el("axis-start").textContent = "0:00";
  el("axis-end").textContent = clock(buckets.length * bucketSec);
  el("timeline-section").hidden = false;
}

async function load() {
  const id = location.hash.slice(1);
  request?.abort();
  clear();
  picker.value = id;
  if (!id) {
    el("title").textContent = "Question insights";
    el("status").textContent =
      "Choose a library lecture to see what learners asked Lily to explain.";
    return;
  }
  const controller = (request = new AbortController());
  el("status").textContent = "Loading question insights…";
  try {
    const response = await fetch(`/lectures/${id}/insights`, {
      signal: controller.signal,
    });
    const summary = await response.json();
    if (!response.ok) throw Error(summary.error);
    el("title").textContent = summary.lecture.title;
    if (summary.withheld) {
      el("status").textContent =
        `Insights appear once at least ${plural(summary.minLearners, "learner")} ` +
        "have shared questions about this lecture.";
      return;
    }
    el("status").textContent = "";
    el("totals").textContent =
      `${plural(summary.questions, "shared question")} from ${plural(summary.learners, "learner")}. ` +
      `Concepts and moments with fewer than ${plural(summary.minLearners, "learner")} are hidden.`;
    el("totals").hidden = false;
    renderTopics(summary);
    renderTimeline(summary);
  } catch (error) {
    if (controller.signal.aborted) return;
    el("status").textContent =
      error.message || "Could not load question insights. Retry.";
  }
}

async function loadLectures() {
  try {
    const response = await fetch("/lectures");
    if (!response.ok) throw Error();
    for (const lecture of await response.json())
      picker.add(new Option(lecture.title, lecture.id));
  } catch {
    el("status").textContent = "Could not load the library. Refresh to retry.";
  }
  load();
}

picker.onchange = () => {
  location.hash = picker.value;
};
window.onhashchange = load;
el("refresh").onclick = load;
loadLectures();
