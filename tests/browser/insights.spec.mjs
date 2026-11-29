import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { fakeSupabase, signIn, supabaseUrl } from "./fake-supabase.mjs";

test.use({ baseURL: "http://127.0.0.1:18788" });
const video = readFileSync(
  new URL("../fixtures/lecture.webm", import.meta.url),
);
const lectureId = "00000000-0000-4000-9000-000000000001";
const otherLectureId = "00000000-0000-4000-9000-000000000002";
const day = 86400000;
const daysAgo = (days) => new Date(Date.now() - days * day).toISOString();
// Stand-in for the backend's HMAC-SHA256 learner keys.
const learner = (n) => String(n).padStart(64, "0");
const question = (
  n,
  topic,
  at_sec,
  question_tag = null,
  follow_up = false,
  days = 10,
  lecture_id = lectureId,
) => ({
  lecture_id,
  learner_key: learner(n),
  at_sec,
  topic,
  question_tag,
  follow_up,
  created_at: daysAgo(days),
});
// Relaxation: four learners, two of them asked again (not landing).
// Priority queues: three learners, recent. Negative edges: one learner (hidden).
const questions = [
  question(
    1,
    "Dijkstra relaxation",
    754,
    "Why relaxation can lower a distance",
  ),
  question(
    2,
    "Dijkstra relaxation",
    770,
    "why relaxation can lower a distance",
  ),
  question(3, "Dijkstra relaxation", 790, "Example of a relaxation step"),
  question(3, "Dijkstra relaxation", 795, "Example of a relaxation step", true),
  question(5, "Dijkstra relaxation", 760, null, false, 9),
  question(5, "Dijkstra relaxation", 762, null, true, 9),
  question(2, "Priority queues", 1500, "Why a heap", false, 2),
  question(4, "Priority queues", 1510, "Why a heap", false, 2),
  question(6, "Priority queues", 1530, "Why a heap", false, 1),
  question(4, "Negative edge weights", 2100, "Why Dijkstra fails"),
  // The same concept in another lecture, for the course overview.
  ...[7, 8, 9].map((n) =>
    question(n, "Dijkstra relaxation", 300, null, false, 3, otherLectureId),
  ),
];
// Relaxation questions ask why, priority queue questions ask for definitions.
for (const q of questions)
  q.category =
    q.topic === "Dijkstra relaxation"
      ? "why"
      : q.topic === "Priority queues"
        ? "definition"
        : "example";
// Six learners watched the first half hour, two of them kept going.
const spans = [
  ...[1, 2, 3, 4, 5, 6].map((n) => ({
    lecture_id: lectureId,
    learner_key: learner(n),
    start_sec: 0,
    end_sec: 1800,
    created_at: daysAgo(10),
  })),
  ...[1, 2].map((n) => ({
    lecture_id: lectureId,
    learner_key: learner(n),
    start_sec: 1800,
    end_sec: 2400,
    created_at: daysAgo(10),
  })),
];

async function setUp(page) {
  const fake = await fakeSupabase(page, {
    users: [
      {
        email: "prof@example.test",
        password: "synthetic-password",
        role: "professor",
      },
      {
        email: "other@example.test",
        password: "synthetic-password",
        role: "professor",
      },
      {
        email: "student@example.test",
        password: "synthetic-password",
        role: "student",
      },
    ],
  });
  const owner = fake.users[0];
  for (const [id, title] of [
    [lectureId, "Week 3 – Shortest paths"],
    [otherLectureId, "Week 4 – Graph search"],
  ]) {
    fake.lectures.push({
      id,
      owner: owner.id,
      title,
      video_type: "video/webm",
      video_bytes: video.length,
      transcript_bytes: null,
      video_path: id + "/video.webm",
      transcript_path: null,
      published_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    });
    fake.objects.set(id + "/video.webm", { bytes: video, type: "video/webm" });
  }
  const changes = [
    {
      id: 1,
      lecture_id: lectureId,
      changed_at: daysAgo(5),
      at_sec: 770,
      note: "Re-recorded the relaxation example",
    },
  ];
  const tables = { lecture_questions: questions, lecture_watch_spans: spans };
  // Mirrors the policies: only the lecture owner or an admin gets rows.
  const pulls = [];
  await page.route(
    new RegExp(
      supabaseUrl.replace(/\./g, "\\.") +
        "/rest/v1/(lecture_questions|lecture_watch_spans|lecture_changes)",
    ),
    (route) => {
      const request = route.request();
      const headers = {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
        "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
      };
      if (request.method() === "OPTIONS")
        return route.fulfill({ status: 204, headers });
      const url = new URL(request.url());
      const table = url.pathname.split("/").at(-1);
      const token = request.headers().authorization?.replace("Bearer ", "");
      const user = fake.users.find((u) => "token-" + u.id === token);
      const owns = (id) => {
        const lecture = fake.lectures.find((l) => l.id === id);
        return (
          lecture && (lecture.owner === user?.id || user?.role === "admin")
        );
      };
      const filter = url.searchParams.get("lecture_id") ?? "";
      const wanted = filter.startsWith("in.(")
        ? filter
            .slice(4, -1)
            .split(",")
            .map((id) => id.replace(/"/g, ""))
        : [filter.replace("eq.", "")];
      pulls.push({ user: user?.email, table, query: url.search });
      if (table === "lecture_changes") {
        if (request.method() === "POST") {
          const input = request.postDataJSON();
          if (!owns(input.lecture_id))
            return route.fulfill({ status: 403, headers, json: {} });
          changes.push({
            id: changes.length + 1,
            changed_at: new Date().toISOString(),
            ...input,
          });
          return route.fulfill({ status: 201, headers, body: "" });
        }
        if (request.method() === "DELETE") {
          const id = Number(url.searchParams.get("id").replace("eq.", ""));
          const index = changes.findIndex(
            (c) => c.id === id && owns(c.lecture_id),
          );
          if (index >= 0) changes.splice(index, 1);
          return route.fulfill({ status: 204, headers, body: "" });
        }
        return route.fulfill({
          headers,
          json: changes.filter(
            (c) => wanted.includes(c.lecture_id) && owns(c.lecture_id),
          ),
        });
      }
      const offset = Number(url.searchParams.get("offset") ?? 0);
      const limit = Number(url.searchParams.get("limit") ?? 1000);
      return route.fulfill({
        headers,
        json: tables[table]
          .filter((r) => wanted.includes(r.lecture_id) && owns(r.lecture_id))
          .slice(offset, offset + limit),
      });
    },
  );
  return { fake, pulls, changes };
}

test("a professor opens insights for their lecture from Your lectures", async ({
  page,
}) => {
  const { pulls } = await setUp(page);
  // The last visit was four days ago, so the Priority queues questions are new.
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key, value),
    ["lily.insights.seen." + lectureId, daysAgo(4)],
  );
  await page.goto("/#professor");
  await signIn(page, "prof@example.test");
  await page
    .getByRole("link", {
      name: "Question insights for Week 3 – Shortest paths",
    })
    .click();
  await expect(page).toHaveURL(new RegExp("#insights/" + lectureId));
  await expect(
    page.getByRole("heading", { name: "Insights · Week 3 – Shortest paths" }),
  ).toBeVisible();
  expect(pulls[0].query).toContain("lecture_id=eq." + lectureId);
  await expect(page.locator("#totals")).toHaveText(
    "10 shared questions from 6 learners out of 6 viewers. Concepts and moments with fewer than 3 learners are hidden.",
  );
  await expect(page.locator("#fresh")).toContainText(
    "3 new questions from 3 learners.",
  );
  await expect(page.locator("#topics > li .topic")).toHaveText([
    "Dijkstra relaxation",
    "Priority queues New",
  ]);
  await expect(page.locator("#topics > li").first()).toContainText(
    "4 learners · 6 questions · 2 follow-ups · mostly around 12:42",
  );
  await expect(page.locator("#topics .stuck")).toHaveText([
    "2 of 4 learners asked again about the same frame. The explanation may not be landing.",
  ]);
  await expect(
    page.locator("#topics > li").first().locator(".tags li"),
  ).toHaveText([
    "Why relaxation can lower a distance ×2",
    "Example of a relaxation step ×2",
  ]);
  await expect(page.locator("#hidden-topics")).toHaveText(
    "1 further concept asked by fewer than 3 learners is hidden.",
  );
});

test("the timeline sits under the video, previews a moment and plays from it", async ({
  page,
}) => {
  await setUp(page);
  await page.goto("/#insights/" + lectureId);
  await signIn(page, "prof@example.test");
  const player = page.locator("#insights-video");
  await expect(player).toBeVisible();
  await expect(page.locator("#timeline-scale")).toBeVisible();
  const busy = page.getByRole("button", {
    name: /^12:00–13:00: 4 questions from 3 learners, 50% of 6 viewers/,
  });
  await busy.hover();
  await expect(page.locator("#moment-preview")).toBeVisible();
  await expect(page.locator("#preview-text")).toContainText(
    "Why relaxation can lower a distance",
  );
  await busy.click();
  await expect
    .poll(() => player.evaluate((v) => v.currentTime))
    .toBeGreaterThan(0);
  await expect(page.locator("#retention")).toBeVisible();
  await page.getByText("Show as table").click();
  await expect(page.locator("#timeline-table")).toContainText("50%");
  // The lone negative-edges question leaves no trace at its moment.
  await expect(page.locator("#timeline-table")).not.toContainText("hidden");
  await expect(page.locator("#timeline-note")).toContainText(
    "Some moments are hidden because fewer than 3 learners asked then.",
  );
  await expect(page.locator("#axis-end")).toHaveText("last watched 39:59");
  // Switching to counts keeps the same moments.
  await page.getByLabel("Number of questions").check();
  await expect(page.locator("#timeline")).toHaveAttribute(
    "aria-label",
    /Busiest moments: 12:00 \(4 questions\)/,
  );
});

test("the follow-up chart, heatmap and trend show what to fix and whether a fix worked", async ({
  page,
}) => {
  const { changes } = await setUp(page);
  await page.goto("/#insights/" + lectureId);
  await signIn(page, "prof@example.test");
  await expect(page.locator("#landing-chart")).toHaveAttribute(
    "aria-label",
    /Dijkstra relaxation 4 learners, 50% asked again; Priority queues 3 learners, 0% asked again/,
  );
  await expect(page.locator("#landing-chart .point.stuck")).toHaveCount(1);
  await expect(page.locator("#heatmap-body tr")).toHaveCount(2);
  await expect(
    page.getByRole("button", {
      name: "Dijkstra relaxation, 10:00–15:00: 4 learners. Play from here.",
    }),
  ).toBeVisible();
  await expect(page.locator("#trend-chart .marker")).toHaveCount(1);
  await expect(page.locator("#changes li").first()).toContainText(
    "at 12:50 · Re-recorded the relaxation example",
  );
  await expect(page.locator("#changes li .note").first()).toHaveText(
    "Asking near 12:50: 67% of 6 viewers in the 14 days before, fewer than 3 learners in the 5 days since.",
  );
  await page.getByLabel("What changed").fill("Posted a heap cheat sheet");
  await page.getByLabel("Video time (optional)").fill("25:00");
  await page.getByRole("button", { name: "Log change" }).click();
  await expect(page.locator("#change-status")).toHaveText("Change logged.");
  await expect(page.locator("#changes > li")).toHaveCount(2);
  expect(changes.at(-1)).toMatchObject({
    lecture_id: lectureId,
    note: "Posted a heap cheat sheet",
    at_sec: 1500,
  });
  await expect(page.locator("#changes li .note").nth(1)).toHaveText(
    "Too soon to compare: check back in a few days.",
  );
  await page
    .getByRole("button", { name: "Delete change: Posted a heap cheat sheet" })
    .click();
  await expect(page.locator("#changes > li")).toHaveCount(1);
});

test("the headline names the hardest moment and where most viewers left", async ({
  page,
}) => {
  await setUp(page);
  await page.goto("/#insights/" + lectureId);
  await signIn(page, "prof@example.test");
  await expect(page.locator("#headline")).toContainText(
    "Hardest moment: 12:00–13:00, 50% of viewers asked, mostly why.",
  );
  await expect(page.locator("#headline")).toContainText(
    "Biggest drop-off: 29:00–30:00, 4 of 6 viewers.",
  );
  await expect(page.locator("#left > li")).toHaveCount(1);
  await expect(page.locator("#left > li")).toContainText(
    "29:00–30:00 4 of 6 viewers stopped watching here (67%)",
  );
  const player = page.locator("#insights-video");
  await page
    .getByRole("button", { name: "Watch where learners left at 29:00" })
    .click();
  await expect
    .poll(() => player.evaluate((v) => v.currentTime))
    .toBeGreaterThan(0);
  await expect(page.locator("#timeline-note")).toContainText(
    "Busiest: 12:00 (why), 25:00 (definition)",
  );
});

test("categories filter the question views and questions asked most are listed", async ({
  page,
}) => {
  await setUp(page);
  await page.goto("/#insights/" + lectureId);
  await signIn(page, "prof@example.test");
  const options = page.locator("#categories .category-option");
  await expect(options.locator(".category-name")).toHaveText([
    "All questions",
    "Why",
    "Definition",
  ]);
  await expect(options.nth(1)).toContainText("4 learners · 6 questions");
  await expect(page.locator("#categories-note")).toContainText(
    "1 kind asked by fewer than 3 learners is hidden.",
  );
  await expect(page.locator("#asked > li")).toHaveCount(1);
  await expect(page.locator("#asked > li")).toContainText(
    "Why a heap Definition3 learners · mostly around 25:10",
  );
  await expect(page.locator("#hidden-asked")).toHaveText(
    "3 further questions asked by fewer than 3 learners are hidden.",
  );

  await page.getByRole("button", { name: /^Why/ }).click();
  await expect(page.getByRole("button", { name: /^Why/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("#topics > li .topic")).toHaveText([
    "Dijkstra relaxation",
  ]);
  await expect(page.locator("#asked > li")).toHaveText([
    "No question has enough learners to show yet.",
  ]);
  await expect(page.locator("#categories-note")).toContainText(
    "Showing only why questions.",
  );
  // Totals and leaving still count every question and viewer.
  await expect(page.locator("#totals")).toContainText(
    "10 shared questions from 6 learners out of 6 viewers.",
  );
  await expect(page.locator("#left > li")).toHaveCount(1);

  await page.getByRole("button", { name: /^All questions/ }).click();
  await expect(page.locator("#topics > li")).toHaveCount(2);
});

test("the course overview ranks lectures and lists concepts that come back", async ({
  page,
}) => {
  const { pulls } = await setUp(page);
  await page.goto("/#professor");
  await signIn(page, "prof@example.test");
  await page.getByRole("link", { name: "Course overview" }).click();
  await expect(page).toHaveURL(/#course$/);
  await expect(page.locator("#course-rows tr")).toHaveCount(2);
  await expect(
    page.locator("#course-rows tr").first().locator("th, td"),
  ).toHaveText(["Week 3 – Shortest paths", "6", "1.7", "100% of 6 viewers"]);
  await expect(
    page.locator("#course-rows tr").nth(1).locator("th, td"),
  ).toHaveText(["Week 4 – Graph search", "3", "1.0", "–"]);
  await expect(page.locator("#recurring > li")).toHaveCount(1);
  await expect(page.locator("#recurring > li")).toContainText(
    "Dijkstra relaxation · 2 lectures, 7 learners in total",
  );
  expect(pulls.find((p) => p.table === "lecture_questions").query).toContain(
    "lecture_id=in.",
  );
  await page
    .locator("#recurring")
    .getByRole("link", { name: "Week 4 – Graph search" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Insights · Week 4 – Graph search" }),
  ).toBeVisible();
});

test("another professor gets no rows and a student cannot open the view", async ({
  page,
}) => {
  await setUp(page);
  await page.goto("/#insights/" + lectureId);
  await signIn(page, "other@example.test");
  await expect(page.locator("#insights-status")).toHaveText(
    "Insights appear once at least 3 learners have shared questions about this lecture.",
  );
  await expect(page.locator("#topics-section")).toBeHidden();
  await expect(page.locator("#insights-video")).toBeHidden();
  if (!(await page.getByRole("button", { name: "Sign out" }).isVisible()))
    await page.getByRole("button", { name: "Account", exact: true }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, "student@example.test");
  await page.goto("/#course");
  await expect(page.locator("#signed-in-role")).toHaveText("Student");
  await expect(page.locator("#course-view")).toBeHidden();
  await page.goto("/#insights/" + lectureId);
  await expect(page.locator("#insights-view")).toBeHidden();
  await expect(page.locator("#library-page")).toBeVisible();
});

test("the professor dashboard sample uses bundled data and no analytics requests", async ({
  page,
}) => {
  const { fake, pulls } = await setUp(page);
  fake.lectures[0].title = "AI 101";
  await page.goto("/#professor");
  await signIn(page, "other@example.test");
  await page.getByRole("link", { name: "Open AI 101" }).click();
  await expect(
    page.getByRole("heading", { name: "AI 101", exact: true }),
  ).toBeVisible();
  await expect
    .poll(() => page.locator("video").evaluate((video) => video.readyState))
    .toBeGreaterThanOrEqual(2);
  await page.getByRole("button", { name: "Open Lily chat" }).click();
  await page.getByRole("button", { name: "Explain on whiteboard" }).click();
  await expect(
    page.getByRole("complementary", { name: "Concept whiteboard" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close chat" }).click();
  await page.getByRole("link", { name: "Professor uploads" }).click();
  const card = page.locator(".professor-sample");
  await expect(card).toContainText("Sample data");
  await expect(card).toContainText("24");
  await expect(card).toContainText("30");
  const analytics = card.getByRole("link", { name: "Sample analytics" });
  await expect(analytics).toHaveText("");
  await analytics.click();
  await expect(page.getByText("Sample data", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /shortest paths with Dijkstra/i }),
  ).toBeVisible();
  await expect(page.locator("#headline")).toContainText("50% of viewers asked");
  await expect(page.locator("#headline")).toContainText("9 of 24 viewers");
  await expect(page.locator("#asked")).toContainText(
    "Why a shorter route replaces the previous distance",
  );

  const definition = page.getByRole("button", { name: /^Definition/ });
  await definition.press("Enter");
  await expect(definition).toBeFocused();
  await expect(definition).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#topics > li .topic")).toHaveText([
    "Priority queues",
  ]);
  const moment = page.getByRole("button", {
    name: /5:00–6:00.*preview this moment/i,
  });
  await moment.click();
  await expect(page.locator("#moment-preview")).toBeVisible();
  await expect(page.locator("#preview-text")).toContainText("Definition");
  await expect(page.getByRole("button", { name: "Log change" })).toBeHidden();
  expect(pulls).toHaveLength(0);
});

test("a student cannot open the sample professor dashboard", async ({
  page,
}) => {
  const { pulls } = await setUp(page);
  await page.goto("/#/courses");
  await signIn(page, "student@example.test");
  await page.goto("/#insights/sample-shortest-paths");
  await expect(page.locator("#library-page")).toBeVisible();
  await expect(page.locator("#insights-view")).toBeHidden();
  expect(pulls).toHaveLength(0);
});

test("a failed pull shows a friendly message instead of the database error", async ({
  page,
}) => {
  await setUp(page);
  // Registered later, so it wins over the setUp route.
  await page.route(supabaseUrl + "/rest/v1/lecture_questions*", (route) =>
    route.fulfill({
      status: 403,
      headers: { "access-control-allow-origin": "*" },
      json: {
        code: "42501",
        message: "permission denied for table lecture_questions",
      },
    }),
  );
  const logged = [];
  page.on("console", (message) => logged.push(message.text()));
  await page.goto("/#insights/" + lectureId);
  await signIn(page, "prof@example.test");
  await expect(page.locator("#insights-status")).toHaveText(
    "Could not load question insights. Refresh to try again.",
  );
  expect(logged.join("\n")).toContain("Could not load question insights");
});
