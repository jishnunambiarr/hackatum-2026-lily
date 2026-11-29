// Question insights view: what learners asked Lily to explain in one lecture.
// Pulls the lecture's rows from Supabase (row-level security limits them to the
// lecture owner and admins), then summarizes and draws them.
import {
  categoryLabels,
  compareChange,
  stuckShare,
  summarize,
} from "./insights-summary.mjs";
import { sampleInsights, sampleInsightsId } from "./data/sample-insights.js";

export const minLearners = 3;
const page = 1000;
const svgNs = "http://www.w3.org/2000/svg";
const el = (id) => document.getElementById(id);
let loads = 0;
// The lecture on screen, so the change form and video controls act on it.
let current = null;

export function clock(seconds) {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    rest = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${rest}` : `${m}:${rest}`;
}
export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const percent = (share) => Math.round(share * 100) + "%";
const date = (value) =>
  new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });

function parseClock(text) {
  const parts = text.trim().split(":").map(Number);
  if (!text.trim()) return null;
  if (parts.some((n) => !Number.isFinite(n))) return NaN;
  return parts.reduce((total, n) => total * 60 + n, 0);
}

function svg(tag, attributes = {}, text) {
  const node = document.createElementNS(svgNs, tag);
  for (const [name, value] of Object.entries(attributes))
    node.setAttribute(name, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

function node(tag, className, text) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (text !== undefined) item.textContent = text;
  return item;
}

// The lecture video and the preview frame exist only while a lecture's insights
// are on screen, so the studio keeps a single <video> on the page.
const player = () => el("insights-video");

// Jump the lecture video to a moment and play it.
function watchAt(seconds) {
  const video = player();
  if (!video) return;
  video.currentTime = seconds;
  video.scrollIntoView({ block: "nearest", behavior: "smooth" });
  video.play().catch(() => {});
}

function watchButton(seconds, label) {
  const button = node("button", "watch", "▶ " + clock(seconds));
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.onclick = () => watchAt(seconds);
  button.hidden = !player();
  return button;
}

const sections = [
  "totals",
  "headline",
  "fresh",
  "categories-section",
  "timeline-section",
  "left-section",
  "topics-section",
  "asked-section",
  "landing-section",
  "heatmap-section",
  "trend-section",
];

// Empties the views drawn from the questions, keeping the video.
function resetViews() {
  for (const id of sections) el(id).hidden = true;
  for (const id of [
    "headline",
    "categories",
    "left",
    "asked",
    "topics",
    "timeline",
    "timeline-table",
    "retention",
    "landing-chart",
    "heatmap-head",
    "heatmap-body",
    "trend-chart",
    "changes",
  ])
    el(id).replaceChildren();
}

function clear() {
  resetViews();
  el("change-status").textContent = "";
  el("change-form").hidden = false;
  el("playhead").hidden = true;
  el("moment-preview").hidden = true;
  for (const video of document.querySelectorAll(
    "#insights-player video, #preview-frame video",
  )) {
    video.pause();
    video.removeAttribute("src");
    video.load();
    video.remove();
  }
}

// A row of tiny columns: how many learners asked about a concept in each period.
function sparkline(trend, label) {
  const width = 120,
    height = 24;
  const chart = svg("svg", {
    class: "sparkline",
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": label,
  });
  const most = Math.max(1, ...trend.map((cell) => cell.learners ?? 0));
  const step = width / Math.max(trend.length, 1);
  trend.forEach((cell, i) => {
    const h = cell.learners
      ? Math.max(2, (height - 2) * (cell.learners / most))
      : 0;
    if (!h) return;
    chart.append(
      svg("rect", {
        x: i * step + 0.5,
        y: height - h,
        width: Math.max(1, step - 1),
        height: h,
      }),
    );
  });
  return chart;
}

function trendText(trend, stepDays) {
  const unit = stepDays === 1 ? "day" : stepDays === 7 ? "week" : "month";
  const last = trend.at(-1);
  const value = last?.learners
    ? plural(last.learners, "learner")
    : `fewer than ${minLearners} learners`;
  return `Learners asking per ${unit}; this ${unit}: ${value}.`;
}

function renderTopics(summary) {
  const most = Math.max(1, ...summary.topics.map((t) => t.learners));
  for (const topic of summary.topics) {
    const item = document.createElement("li");
    const name = node("span", "topic", topic.topic ?? "Untagged");
    if (topic.fresh) name.append(" ", node("span", "new-chip", "New"));
    const bar = node("span", "bar");
    bar.style.width = (100 * topic.learners) / most + "%";
    const detail = node(
      "span",
      "detail",
      [
        plural(topic.learners, "learner"),
        plural(topic.questions, "question"),
        plural(topic.followUps, "follow-up"),
        "mostly around " + clock(topic.typicalSec),
      ].join(" · "),
    );
    item.append(name, bar, detail, " ");
    item.append(
      watchButton(
        topic.typicalSec,
        `Watch ${topic.topic ?? "untagged questions"} at ${clock(topic.typicalSec)}`,
      ),
    );
    if (topic.stuck)
      item.append(
        node(
          "p",
          "stuck",
          `${topic.followUpLearners} of ${topic.learners} learners asked again about the same frame. The explanation may not be landing.`,
        ),
      );
    if (topic.tags?.length) {
      const tags = node("ul", "tags");
      tags.setAttribute("aria-label", "What learners asked");
      for (const { tag, count } of topic.tags)
        tags.append(node("li", "", count > 1 ? `${tag} ×${count}` : tag));
      item.append(tags);
    }
    if (summary.trend.starts.length > 1)
      item.append(
        sparkline(topic.trend, trendText(topic.trend, summary.trend.stepDays)),
      );
    el("topics").append(item);
  }
  if (!summary.topics.length)
    el("topics").append(
      node("li", "", "No concept has enough learners to show yet."),
    );
  el("hidden-topics").hidden = !summary.hiddenTopics;
  el("hidden-topics").textContent =
    `${plural(summary.hiddenTopics, "further concept")} asked by fewer than ` +
    `${plural(summary.minLearners, "learner")} ${summary.hiddenTopics === 1 ? "is" : "are"} hidden.`;
  el("topics-section").hidden = false;
}

function bucketText(bucket, bucketSec, normalized) {
  const range = `${clock(bucket.startSec)}–${clock(bucket.startSec + bucketSec)}`;
  let text = bucket.questions
    ? `${range}: ${plural(bucket.questions, "question")} from ${plural(bucket.learners, "learner")}`
    : `${range}: none to show`;
  if (normalized && bucket.share != null)
    text += `, ${percent(bucket.share)} of ${plural(bucket.viewers, "viewer")}`;
  if (bucket.category) text += `, mostly ${categoryName(bucket.category)}`;
  return text;
}

const categoryName = (category) => categoryLabels[category].toLowerCase();

function categoryChip(category) {
  const chip = node("span", "category-chip", categoryLabels[category]);
  chip.dataset.category = category;
  return chip;
}

function showPreview(column, bucket, summary) {
  const preview = el("moment-preview");
  const { bucketSec } = summary.timeline;
  el("preview-text").replaceChildren(
    node("strong", "", bucketText(bucket, bucketSec, summary.normalized)),
  );
  if (bucket.category)
    el("preview-text").append(" ", categoryChip(bucket.category));
  for (const { tag } of bucket.tags ?? [])
    el("preview-text").append(node("span", "preview-tag", tag));
  const frame = el("preview-video");
  if (frame) frame.currentTime = bucket.startSec + bucketSec / 2;
  preview.hidden = false;
  const wrap = el("timeline-wrap").getBoundingClientRect();
  const box = column.getBoundingClientRect();
  const left = box.left - wrap.left + box.width / 2;
  preview.style.left =
    Math.min(Math.max(left, 110), Math.max(110, wrap.width - 110)) + "px";
}

function renderTimeline(summary, scale) {
  const { bucketSec, buckets } = summary.timeline;
  const share = scale === "share" && summary.normalized;
  const sample = current?.sample;
  const value = (b) => (share ? (b.share ?? 0) : (b.questions ?? 0));
  const most = Math.max(share ? 0.01 : 1, ...buckets.map(value));
  const timeline = el("timeline");
  const table = el("timeline-table");
  timeline.replaceChildren();
  table.replaceChildren();
  const peaks = buckets
    .filter((b) => value(b))
    .sort((a, b) => value(b) - value(a))
    .slice(0, 3);
  for (const bucket of buckets) {
    const text = bucketText(bucket, bucketSec, summary.normalized);
    const column = node("button", "column");
    column.type = "button";
    column.setAttribute(
      "aria-label",
      text + (sample ? ". Preview this moment." : ". Play from here."),
    );
    const fill = node("span");
    fill.style.height = (100 * value(bucket)) / most + "%";
    column.append(fill);
    column.onclick = sample
      ? () => showPreview(column, bucket, summary)
      : () => watchAt(bucket.startSec);
    column.onmouseenter = column.onfocus = () =>
      showPreview(column, bucket, summary);
    column.onmouseleave = column.onblur = () =>
      (el("moment-preview").hidden = true);
    timeline.append(column);
    const row = document.createElement("tr");
    const cells = [
      `${clock(bucket.startSec)}–${clock(bucket.startSec + bucketSec)}`,
      bucket.questions ?? "–",
      bucket.learners ?? "–",
      bucket.category ? categoryLabels[bucket.category] : "–",
    ];
    if (summary.normalized)
      cells.push(
        bucket.viewers ?? "too few",
        bucket.share == null ? "–" : percent(bucket.share),
      );
    for (const cellValue of cells) row.append(node("td", "", cellValue));
    table.append(row);
  }
  for (const header of document.querySelectorAll(".viewer-col"))
    header.hidden = !summary.normalized;
  timeline.setAttribute(
    "aria-label",
    peaks.length
      ? "Busiest moments: " +
          peaks
            .map((b) =>
              share
                ? `${clock(b.startSec)} (${percent(b.share)} of viewers)`
                : `${clock(b.startSec)} (${plural(b.questions, "question")})`,
            )
            .join(", ")
      : "No moment has enough learners to show yet.",
  );
  el("timeline-note").textContent =
    `Each column covers ${clock(bucketSec)} of video. ` +
    (share
      ? "Heights show the share of learners still watching who asked, so a quiet end of the lecture is not mistaken for a clear one. "
      : summary.normalized
        ? ""
        : "Counts are not yet adjusted for how many learners watched each part. ") +
    (peaks.length
      ? "Busiest: " +
        peaks
          .map(
            (b) =>
              clock(b.startSec) +
              (b.category ? ` (${categoryName(b.category)})` : ""),
          )
          .join(", ") +
        (current?.sample
          ? ". Select a column to preview that moment."
          : ". Hover or focus a column to preview it, click to play from there.")
      : "") +
    (summary.timeline.hiddenMoments
      ? ` Some moments are hidden because fewer than ${plural(minLearners, "learner")} asked then.`
      : "");
  renderRetention(summary);
  el("axis-start").textContent = "0:00";
  // The timeline ends at the last question or playback, not at the end of the video.
  el("axis-end").textContent =
    (summary.timeline.endsAt === "playback"
      ? "last watched "
      : "last question ") + clock(summary.timeline.lastSec);
  el("timeline-section").hidden = false;
}

// How many learners were still watching, as a line under the bars.
function renderRetention(summary) {
  const line = el("retention");
  line.replaceChildren();
  const known = summary.timeline.buckets.map((b) => b.viewers);
  const hide = !summary.normalized || !known.some(Boolean);
  // SVG elements have no hidden property, only the attribute.
  line.toggleAttribute("hidden", hide);
  el("retention-note").hidden = hide;
  if (hide) return;
  const most = Math.max(...known.map((v) => v ?? 0));
  const step = 100 / known.length;
  const points = known
    .map((v, i) => [i * step + step / 2, 19 - 18 * ((v ?? 0) / most)])
    .map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`)
    .join(" ");
  line.append(
    svg("polyline", { points, "vector-effect": "non-scaling-stroke" }),
  );
}

// The two things a professor should look at first: the moment most viewers
// asked about, and the moment most of them left.
function hardestMoment(summary) {
  const shown = summary.timeline.buckets.filter((b) => b.learners);
  const withShares = shown.filter((b) => b.share != null);
  const rank = withShares.length
    ? (a, b) => b.share - a.share
    : (a, b) => b.learners - a.learners;
  const candidates = withShares.length ? withShares : shown;
  return candidates.sort(rank)[0] ?? null;
}

function renderHeadline(summary, overall) {
  const line = el("headline");
  const hardest = hardestMoment(summary);
  const { bucketSec } = summary.timeline;
  if (hardest) {
    const asked =
      summary.normalized && hardest.share != null
        ? `${percent(hardest.share)} of viewers asked`
        : `${plural(hardest.learners, "learner")} asked`;
    const item = node("span", "headline-item");
    line.append(item);
    item.append(
      node("strong", "", "Hardest moment: "),
      `${clock(hardest.startSec)}–${clock(hardest.startSec + bucketSec)}, ${asked}` +
        (hardest.category ? `, mostly ${categoryName(hardest.category)}` : "") +
        ". ",
      watchButton(
        hardest.startSec,
        `Watch the hardest moment at ${clock(hardest.startSec)}`,
      ),
    );
  }
  // Leaving does not depend on the category filter.
  const most = overall.left[0];
  if (most) {
    const item = node("span", "headline-item");
    line.append(item);
    item.append(
      node("strong", "", "Biggest drop-off: "),
      `${clock(most.startSec)}–${clock(most.startSec + overall.timeline.bucketSec)}, ` +
        `${most.left} of ${plural(most.viewers, "viewer")}. `,
      watchButton(
        most.startSec,
        `Watch where most viewers left at ${clock(most.startSec)}`,
      ),
    );
  }
  line.hidden = !hardest && !most;
}

function renderCategories(overall) {
  const list = el("categories");
  const chosen = current.category;
  const most = Math.max(1, ...overall.categories.map((c) => c.learners));
  const option = (category, label, detail, share) => {
    const button = node("button", "category-option");
    button.type = "button";
    button.setAttribute("aria-pressed", String(chosen === category));
    if (category) button.dataset.category = category;
    button.append(
      node("span", "category-name", label),
      node("span", "detail", detail),
    );
    if (share != null) {
      const bar = node("span", "bar");
      bar.style.width = 100 * share + "%";
      button.append(bar);
    }
    button.onclick = () => chooseCategory(category);
    list.append(button);
  };
  option(null, "All questions", plural(overall.learners, "learner"));
  for (const c of overall.categories)
    option(
      c.category,
      c.label,
      `${plural(c.learners, "learner")} · ${plural(c.questions, "question")}`,
      c.learners / most,
    );
  el("categories-note").textContent = overall.categories.length
    ? (chosen
        ? `Showing only ${categoryName(chosen)} questions. Where students left counts every viewer. `
        : "Choose a kind of question to show only those below. ") +
      (overall.hiddenCategories
        ? `${plural(overall.hiddenCategories, "kind")} asked by fewer than ${plural(minLearners, "learner")} ${overall.hiddenCategories === 1 ? "is" : "are"} hidden.`
        : "")
    : "No kind of question has enough learners to show yet.";
  el("categories-section").hidden = false;
}

function chooseCategory(category) {
  if (!current) return;
  current.category = category;
  render();
  el("categories").querySelector('[aria-pressed="true"]')?.focus();
}

function renderLeft(summary) {
  const list = el("left");
  const { bucketSec } = summary.timeline;
  for (const moment of summary.left) {
    const item = node("li");
    item.append(
      node(
        "span",
        "moment",
        `${clock(moment.startSec)}–${clock(moment.startSec + bucketSec)}`,
      ),
      " ",
      node(
        "span",
        "detail",
        `${moment.left} of ${plural(moment.viewers, "viewer")} stopped watching here (${percent(moment.share)})`,
      ),
      " ",
      watchButton(
        moment.startSec,
        `Watch where learners left at ${clock(moment.startSec)}`,
      ),
    );
    if (moment.category) {
      const asked = node("p", "note", "Questions at this moment ");
      asked.append(categoryChip(moment.category));
      item.append(asked);
    }
    list.append(item);
  }
  if (!summary.left.length)
    list.append(
      node(
        "li",
        "note",
        `No moment where at least ${plural(minLearners, "learner")} stopped watching.`,
      ),
    );
  el("left-note").textContent =
    "Moments where the most learners were last seen watching. " +
    "The final observed moment is excluded." +
    (summary.hiddenLeft
      ? ` Moments where fewer than ${plural(minLearners, "learner")} left are hidden.`
      : "");
  el("left-section").hidden = false;
}

function renderAsked(summary) {
  const list = el("asked");
  const most = Math.max(1, ...summary.asked.map((a) => a.learners));
  for (const asked of summary.asked) {
    const item = node("li");
    const name = node("span", "topic", asked.tag);
    if (asked.category) name.append(" ", categoryChip(asked.category));
    const bar = node("span", "bar");
    bar.style.width = (100 * asked.learners) / most + "%";
    item.append(
      name,
      bar,
      node(
        "span",
        "detail",
        `${plural(asked.learners, "learner")} · mostly around ${clock(asked.typicalSec)}`,
      ),
      " ",
      watchButton(
        asked.typicalSec,
        `Watch “${asked.tag}” at ${clock(asked.typicalSec)}`,
      ),
    );
    list.append(item);
  }
  if (!summary.asked.length)
    list.append(node("li", "", "No question has enough learners to show yet."));
  el("hidden-asked").hidden = !summary.hiddenAsked;
  el("hidden-asked").textContent =
    `${plural(summary.hiddenAsked, "further question")} asked by fewer than ` +
    `${plural(minLearners, "learner")} ${summary.hiddenAsked === 1 ? "is" : "are"} hidden.`;
  el("asked-section").hidden = false;
}

function renderLanding(summary) {
  const chart = el("landing-chart");
  const topics = summary.topics;
  if (!topics.length) return;
  const w = 640,
    h = 300,
    left = 48,
    right = 16,
    top = 16,
    bottom = 40;
  const most = Math.max(...topics.map((t) => t.learners));
  const x = (learners) =>
    left + ((w - left - right) * learners) / Math.max(most, 1);
  const y = (share) => top + (h - top - bottom) * (1 - share);
  chart.append(
    svg("line", {
      x1: left,
      x2: w - right,
      y1: y(0),
      y2: y(0),
      class: "axis-line",
    }),
    svg("line", { x1: left, x2: left, y1: top, y2: y(0), class: "axis-line" }),
    svg("line", {
      x1: left,
      x2: w - right,
      y1: y(stuckShare),
      y2: y(stuckShare),
      class: "threshold",
    }),
    svg(
      "text",
      { x: left + 8, y: y(stuckShare) - 6, class: "zone" },
      "Above: explanation not landing",
    ),
    svg(
      "text",
      { x: left + 8, y: y(stuckShare) + 16, class: "zone" },
      "Below: settled by one answer",
    ),
    svg("text", { x: left - 6, y: y(1) + 4, "text-anchor": "end" }, "100%"),
    svg("text", { x: left - 6, y: y(0) + 4, "text-anchor": "end" }, "0%"),
    svg(
      "text",
      { x: (left + w - right) / 2, y: h - 8, "text-anchor": "middle" },
      "Learners who asked →",
    ),
    svg("text", { x: left, y: h - 8 }, "0"),
    svg("text", { x: w - right, y: h - 8, "text-anchor": "end" }, String(most)),
  );
  const described = [];
  for (const topic of topics) {
    const share = topic.followUpLearners / topic.learners;
    const label = topic.topic ?? "Untagged";
    const cx = x(topic.learners),
      cy = y(share);
    const point = svg("g", { class: "point" + (topic.stuck ? " stuck" : "") });
    point.append(
      svg("circle", { cx, cy, r: 7 }),
      svg(
        "text",
        {
          x: cx + (cx > w - 160 ? -11 : 11),
          y: cy + 4,
          "text-anchor": cx > w - 160 ? "end" : "start",
        },
        label.length > 28 ? label.slice(0, 27) + "…" : label,
      ),
      svg(
        "title",
        {},
        `${label}: ${plural(topic.learners, "learner")}, ${topic.followUpLearners} asked again (${percent(share)})`,
      ),
    );
    point.addEventListener("click", () => watchAt(topic.typicalSec));
    chart.append(point);
    described.push(
      `${label} ${topic.learners} learners, ${percent(share)} asked again`,
    );
  }
  chart.setAttribute(
    "aria-label",
    "Concepts by learners who asked and share who asked again: " +
      described.join("; "),
  );
  el("landing-section").hidden = false;
}

function renderHeatmap(summary) {
  const { binSec, bins, rows } = summary.heatmap;
  if (!rows.length) return;
  const head = el("heatmap-head");
  head.append(node("th", "", "Concept"));
  for (const start of bins) {
    const th = node("th", "", clock(start));
    th.scope = "col";
    head.append(th);
  }
  const most = Math.max(
    1,
    ...rows.flatMap((r) => r.cells.map((c) => c.learners ?? 0)),
  );
  for (const row of rows) {
    const tr = document.createElement("tr");
    const th = node("th", "", row.topic ?? "Untagged");
    th.scope = "row";
    tr.append(th);
    row.cells.forEach((cell, i) => {
      const td = document.createElement("td");
      if (cell.learners) {
        const button = node("button", "cell", String(cell.learners));
        button.type = "button";
        button.style.setProperty("--level", (cell.learners / most).toFixed(2));
        if (cell.learners / most > 0.55) button.classList.add("strong");
        button.setAttribute(
          "aria-label",
          `${row.topic ?? "Untagged"}, ${clock(bins[i])}–${clock(bins[i] + binSec)}: ${plural(cell.learners, "learner")}. Play from here.`,
        );
        button.onclick = () => watchAt(bins[i]);
        td.append(button);
      }
      tr.append(td);
    });
    el("heatmap-body").append(tr);
  }
  el("heatmap-note").textContent =
    `Learners who asked about each concept in each ${clock(binSec)} of video. ` +
    "A concept confined to one column points at one slide or example; one spread across the row is a thread through the whole lecture. " +
    (summary.heatmap.hiddenCells
      ? `Some cells are hidden because fewer than ${plural(minLearners, "learner")} asked there.`
      : "");
  el("heatmap-section").hidden = false;
}

function renderTrend(summary, changes) {
  const { starts, stepDays, overall } = summary.trend;
  const chart = el("trend-chart");
  chart.replaceChildren();
  const w = 640,
    h = 160,
    left = 8,
    bottom = 22,
    top = 18;
  const unit = stepDays === 1 ? "day" : stepDays === 7 ? "week" : "month";
  const most = Math.max(1, ...overall.map((c) => c.learners ?? 0));
  const step = (w - 2 * left) / Math.max(starts.length, 1);
  overall.forEach((cell, i) => {
    const barH = cell.learners
      ? (h - top - bottom) * (cell.learners / most)
      : 0;
    if (!barH) return;
    const bar = svg("rect", {
      x: left + i * step + 1,
      y: h - bottom - barH,
      width: Math.max(1, step - 2),
      height: barH,
    });
    bar.append(
      svg(
        "title",
        {},
        `${unit} of ${date(starts[i])}: ` + plural(cell.learners, "learner"),
      ),
    );
    chart.append(bar);
  });
  const end = starts.length ? starts.at(-1) + stepDays * 86400000 : 0;
  for (const change of changes) {
    const at = Date.parse(change.changed_at);
    if (!starts.length || at < starts[0] || at > end) continue;
    const cx = left + ((w - 2 * left) * (at - starts[0])) / (end - starts[0]);
    chart.append(
      svg("line", {
        x1: cx,
        x2: cx,
        y1: top - 6,
        y2: h - bottom,
        class: "marker",
      }),
      svg(
        "text",
        { x: cx + 4, y: top - 6, class: "marker-label" },
        change.note.length > 34 ? change.note.slice(0, 33) + "…" : change.note,
      ),
    );
  }
  if (starts.length) {
    chart.append(
      svg("text", { x: left, y: h - 6 }, date(starts[0])),
      svg("text", { x: w - left, y: h - 6, "text-anchor": "end" }, "today"),
    );
  }
  chart.setAttribute(
    "aria-label",
    `Learners asking per ${unit}: ` +
      overall
        .map((c, i) => `${date(starts[i])} ${c.learners ?? "–"}`)
        .join(", ") +
      (changes.length ? `. ${plural(changes.length, "logged change")}.` : ""),
  );
  el("trend-note").textContent =
    `Learners who asked about this lecture each ${unit}. ` +
    (current?.sample ? "" : "Dashed lines mark the changes you logged.") +
    (summary.trend.hiddenPeriods
      ? ` Periods with fewer than ${plural(minLearners, "learner")} are left blank.`
      : "");
  el("trend-section").hidden = false;
}

function comparisonText(result, change) {
  const where =
    change.at_sec == null ? "" : ` near ${clock(Number(change.at_sec))}`;
  if (result.afterDays < 1)
    return `Too soon to compare: check back in a few days.`;
  const side = (s) =>
    s.share != null
      ? `${percent(s.share)} of ${plural(s.viewers, "viewer")}`
      : s.learners
        ? plural(s.learners, "learner")
        : `fewer than ${minLearners} learners`;
  const days = Math.round(result.afterDays);
  return (
    `Asking${where}: ${side(result.before)} in the 14 days before, ` +
    `${side(result.after)} in the ${plural(days, "day")} since.`
  );
}

function renderChanges(rows, spans, changes) {
  const list = el("changes");
  list.replaceChildren();
  for (const change of changes) {
    const item = node("li");
    const head = node(
      "span",
      "change-head",
      date(change.changed_at) +
        (change.at_sec == null ? "" : ` · at ${clock(Number(change.at_sec))}`) +
        " · " +
        change.note,
    );
    const result = compareChange(rows, change, minLearners, { spans });
    const remove = node("button", "", "Delete");
    remove.type = "button";
    remove.setAttribute("aria-label", "Delete change: " + change.note);
    remove.onclick = () => deleteChange(change.id);
    item.append(
      head,
      " ",
      remove,
      node("p", "note", comparisonText(result, change)),
    );
    list.append(item);
  }
  if (!changes.length)
    list.append(node("li", "note", "No changes logged yet."));
}

async function pullAll(client, table, columns, filter) {
  const rows = [];
  for (let from = 0; ; from += page) {
    const { data, error } = await filter(client.from(table).select(columns))
      .order("id")
      .range(from, from + page - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < page) return rows;
  }
}

// Tables from the visualizations migration are optional: an older database
// without them still gets the question views.
const optional = (promise) => promise.catch(() => null);

export const questionColumns =
  "lecture_id,learner_key,at_sec,topic,question_tag,category,follow_up,created_at";
// Databases without the cache_recording migration have no category column.
const columnsWithoutCategory = questionColumns.replace(",category", "");
export const spanColumns =
  "lecture_id,learner_key,start_sec,end_sec,created_at";

export async function pullQuestions(client, filter) {
  try {
    return await pullAll(client, "lecture_questions", questionColumns, filter);
  } catch (error) {
    if (error?.code !== "42703") throw error;
    return pullAll(client, "lecture_questions", columnsWithoutCategory, filter);
  }
}
export function pullSpans(client, filter) {
  return optional(pullAll(client, "lecture_watch_spans", spanColumns, filter));
}

async function pullChanges(client, lectureId) {
  const { data, error } = await client
    .from("lecture_changes")
    .select("id,changed_at,at_sec,note")
    .eq("lecture_id", lectureId)
    .order("changed_at");
  return error ? null : data;
}

async function loadVideo(client, path, id) {
  if (!path) return;
  const signed = await client.storage
    .from("lectures")
    .createSignedUrl(path, 3600);
  if (id !== loads || !signed.data?.signedUrl) return;
  const video = document.createElement("video");
  video.id = "insights-video";
  video.controls = true;
  video.preload = "metadata";
  video.src = signed.data.signedUrl;
  const frame = document.createElement("video");
  frame.id = "preview-video";
  frame.muted = true;
  frame.preload = "metadata";
  frame.src = signed.data.signedUrl;
  el("insights-player").replaceChildren(video);
  el("preview-frame").replaceChildren(frame);
  for (const button of document.querySelectorAll("#insights-view .watch"))
    button.hidden = false;
  video.ontimeupdate = () => {
    const { buckets, bucketSec } = current?.summary.timeline ?? {};
    if (!buckets?.length) return;
    const playhead = el("playhead");
    playhead.hidden = false;
    playhead.style.left =
      Math.min(100, (100 * video.currentTime) / (buckets.length * bucketSec)) +
      "%";
  };
}

const seenKey = (lectureId) => "lily.insights.seen." + lectureId;

function renderFresh(summary) {
  const fresh = summary.fresh;
  if (!fresh) return;
  const when = date(fresh.since);
  el("fresh").textContent = fresh.learners
    ? `Since your last visit (${when}): ${plural(fresh.questions, "new question")} from ${plural(fresh.learners, "learner")}.`
    : `Since your last visit (${when}): new questions from fewer than ${plural(minLearners, "learner")}, so none to show.`;
  el("fresh").hidden = false;
}

async function refreshChanges() {
  if (!current) return;
  const { client, lectureId, viewRows, spans, summary } = current;
  const changes = await pullChanges(client, lectureId);
  if (current?.lectureId !== lectureId) return;
  current.changes = changes ?? [];
  renderTrend(summary, current.changes);
  renderChanges(viewRows, spans, current.changes);
}

async function deleteChange(id) {
  if (!current) return;
  const generation = loads;
  const { error } = await current.client
    .from("lecture_changes")
    .delete()
    .eq("id", id);
  if (generation !== loads) return;
  el("change-status").textContent = error
    ? "Could not delete the change. Try again."
    : "Change deleted.";
  refreshChanges();
}

function mountChangeForm() {
  const form = el("change-form");
  if (form.dataset.mounted) return;
  form.dataset.mounted = "1";
  el("change-use-time").onclick = () => {
    const video = player();
    if (video) el("change-time").value = clock(video.currentTime);
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (!current) return;
    const atSec = parseClock(el("change-time").value);
    if (Number.isNaN(atSec)) {
      el("change-status").textContent = "Write the video time as m:ss.";
      return;
    }
    const generation = loads;
    const { error } = await current.client.from("lecture_changes").insert({
      lecture_id: current.lectureId,
      note: el("change-note").value.trim(),
      at_sec: atSec,
    });
    if (generation !== loads) return;
    el("change-status").textContent = error
      ? "Could not log the change. Try again."
      : "Change logged.";
    if (!error) form.reset();
    refreshChanges();
  };
  for (const input of document.querySelectorAll('input[name="timeline-scale"]'))
    input.onchange = () => {
      if (current) renderTimeline(current.summary, input.value);
    };
}

// Stops the lecture video when the professor leaves the view.
export function leaveInsights() {
  loads++;
  current = null;
  player()?.pause();
}

// Draws the lecture on screen. With a category chosen, the question views show
// only that kind of question; totals, categories and leaving count everything.
function render() {
  const { overall, rows, spans, category } = current;
  current.viewRows = category
    ? rows.filter((row) => row.category === category)
    : rows;
  const summary = category
    ? summarize(current.viewRows, minLearners, { spans })
    : overall;
  current.summary = summary;
  resetViews();
  el("totals").textContent =
    `${plural(overall.questions, "shared question")} from ${plural(overall.learners, "learner")}` +
    (overall.viewers
      ? ` out of ${plural(overall.viewers, "viewer")}. `
      : ". ") +
    `Concepts and moments with fewer than ${plural(overall.minLearners, "learner")} are hidden.`;
  el("totals").hidden = false;
  renderHeadline(summary, overall);
  renderFresh(overall);
  if (overall.categories.length) renderCategories(overall);
  el("timeline-scale").hidden = !summary.normalized;
  const scale = document.querySelector(
    'input[name="timeline-scale"]:checked',
  ).value;
  renderTimeline(summary, scale);
  if (overall.normalized) renderLeft(overall);
  renderTopics(summary);
  renderAsked(summary);
  renderLanding(summary);
  renderHeatmap(summary);
  if (current.canLogChanges) {
    renderTrend(summary, current.changes);
    renderChanges(current.viewRows, spans, current.changes);
  } else if (summary.trend.starts.length) {
    renderTrend(summary, []);
    el("change-form").hidden = true;
  }
}

// Loads and shows the insights of one lecture. Later calls supersede earlier ones.
export async function showInsights(client, lectureId) {
  const id = ++loads;
  current = null;
  clear();
  mountChangeForm();
  el("insights-title").textContent = "Question insights";
  el("insights-status").textContent = "Loading question insights…";
  if (lectureId === sampleInsightsId) {
    const { title, questions, spans } = sampleInsights();
    current = {
      sample: true,
      rows: questions,
      spans,
      overall: summarize(questions, minLearners, { spans }),
      category: null,
    };
    el("insights-title").textContent = "Insights · " + title;
    el("insights-status").textContent = "";
    render();
    return;
  }
  const byLecture = (query) => query.eq("lecture_id", lectureId);
  try {
    const [lecture, rows, spans, changes] = await Promise.all([
      client
        .from("lectures")
        .select("title,video_path")
        .eq("id", lectureId)
        .single(),
      pullQuestions(client, byLecture),
      pullSpans(client, byLecture),
      pullChanges(client, lectureId),
    ]);
    if (id !== loads) return;
    const since = localStorage.getItem(seenKey(lectureId));
    const summary = summarize(rows, minLearners, { spans: spans ?? [], since });
    if (lecture.data)
      el("insights-title").textContent = "Insights · " + lecture.data.title;
    if (summary.withheld) {
      el("insights-status").textContent =
        `Insights appear once at least ${plural(summary.minLearners, "learner")} ` +
        "have shared questions about this lecture.";
      return;
    }
    current = {
      client,
      lectureId,
      rows,
      spans: spans ?? [],
      overall: summary,
      summary,
      changes: changes ?? [],
      // The changes table is missing on databases without the visualizations migration.
      canLogChanges: Boolean(changes),
      // A category from the filter, or null for every question.
      category: null,
    };
    el("insights-status").textContent = "";
    render();
    localStorage.setItem(seenKey(lectureId), new Date().toISOString());
    await loadVideo(client, lecture.data?.video_path, id);
  } catch (error) {
    // Raw PostgREST or network errors are for developers, not professors.
    console.error("Could not load question insights", error);
    if (id === loads)
      el("insights-status").textContent =
        "Could not load question insights. Refresh to try again.";
  }
}
