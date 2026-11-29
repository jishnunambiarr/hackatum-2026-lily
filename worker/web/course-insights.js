// Course overview: question insights across all of a professor's lectures.
// Row-level security already limits the rows to lectures the viewer owns (or all
// lectures for an admin), so the queries filter by the viewer's own lectures.
import { summarizeCourse } from "./insights-summary.mjs";
import {
  minLearners,
  percent,
  plural,
  pullQuestions,
  pullSpans,
} from "./insights.js";

const el = (id) => document.getElementById(id);
let loads = 0;

function cell(content) {
  const td = document.createElement("td");
  td.append(content);
  return td;
}

function insightsLink(lecture) {
  const link = document.createElement("a");
  link.href = "#insights/" + lecture.id;
  link.textContent = lecture.title;
  return link;
}

function renderLectures(course) {
  const rows = el("course-rows");
  const mostShare = Math.max(
    0.01,
    ...course.lectures.map((l) => l.askedShare ?? 0),
  );
  const mostPer = Math.max(1, ...course.lectures.map((l) => l.perLearner ?? 0));
  const anyViewers = course.lectures.some((l) => l.viewers);
  for (const lecture of course.lectures) {
    const tr = document.createElement("tr");
    const th = document.createElement("th");
    th.scope = "row";
    th.append(insightsLink(lecture));
    // No learners and too few look the same.
    const hidden =
      lecture.learners == null
        ? `fewer than ${minLearners}`
        : String(lecture.learners);
    const per = document.createElement("span");
    per.className = "meter";
    if (lecture.perLearner != null) {
      per.style.setProperty(
        "--level",
        (lecture.perLearner / mostPer).toFixed(2),
      );
      per.textContent = lecture.perLearner.toFixed(1);
    } else per.textContent = "–";
    const share = document.createElement("span");
    share.className = "meter";
    if (lecture.askedShare != null) {
      share.style.setProperty(
        "--level",
        (lecture.askedShare / mostShare).toFixed(2),
      );
      share.textContent = `${percent(lecture.askedShare)} of ${plural(lecture.viewers, "viewer")}`;
    } else share.textContent = "–";
    tr.append(th, cell(hidden), cell(per), cell(share));
    rows.append(tr);
  }
  el("course-note").textContent =
    (anyViewers
      ? "Sorted by the share of viewers who asked Lily something, then by questions per learner. "
      : "Sorted by questions per learner who asked. Shares of viewers appear once lectures report playback. ") +
    `Lectures with fewer than ${plural(minLearners, "learner")} show no counts.`;
  el("course-lectures-section").hidden = false;
}

function renderRecurring(course) {
  const list = el("recurring");
  for (const concept of course.recurring) {
    const item = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = concept.topic;
    item.append(
      name,
      ` · ${plural(concept.lectures.length, "lecture")}, ${plural(concept.learners, "learner")} in total`,
    );
    const lectures = document.createElement("ul");
    lectures.className = "tags";
    for (const lecture of concept.lectures) {
      const chip = document.createElement("li");
      chip.append(
        insightsLink(lecture),
        ` · ${plural(lecture.learners, "learner")}`,
      );
      lectures.append(chip);
    }
    item.append(lectures);
    list.append(item);
  }
  el("recurring-empty").hidden = course.recurring.length > 0;
  el("recurring-section").hidden = false;
}

export async function showCourse(client, ownerId) {
  const id = ++loads;
  for (const section of ["course-lectures-section", "recurring-section"])
    el(section).hidden = true;
  el("course-rows").replaceChildren();
  el("recurring").replaceChildren();
  el("course-status").textContent = "Loading the course overview…";
  try {
    const mine = await client
      .from("lectures")
      .select("id,title")
      .eq("owner", ownerId)
      .not("published_at", "is", null)
      .order("created_at");
    if (mine.error) throw mine.error;
    if (id !== loads) return;
    if (!mine.data.length) {
      el("course-status").textContent =
        "Upload a lecture to see the course overview.";
      return;
    }
    const ids = mine.data.map((l) => l.id);
    const ofMine = (query) => query.in("lecture_id", ids);
    const [rows, spans] = await Promise.all([
      pullQuestions(client, ofMine),
      pullSpans(client, ofMine),
    ]);
    if (id !== loads) return;
    const course = summarizeCourse(mine.data, rows, minLearners, {
      spans: spans ?? [],
    });
    el("course-status").textContent = "";
    renderLectures(course);
    renderRecurring(course);
  } catch (error) {
    console.error("Could not load the course overview", error);
    if (id === loads)
      el("course-status").textContent =
        "Could not load the course overview. Refresh to try again.";
  }
}

// Invalidate pending requests when the React route unmounts.
export function leaveCourse() {
  loads++;
}
