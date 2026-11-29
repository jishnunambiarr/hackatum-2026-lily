import { test, expect } from "@playwright/test";
import { fakeSupabase, signIn, supabaseUrl } from "./fake-supabase.mjs";

test.use({ baseURL: "http://127.0.0.1:18788" });
const lectureId = "00000000-0000-4000-9000-000000000001";
// Stand-in for the backend's HMAC-SHA256 learner keys.
const learner = (n) => String(n).padStart(64, "0");
const question = (
  n,
  topic,
  at_sec,
  question_tag = null,
  follow_up = false,
) => ({
  lecture_id: lectureId,
  learner_key: learner(n),
  at_sec,
  topic,
  question_tag,
  follow_up,
});
// Four learners: relaxation is asked by three, negative edges by one (hidden).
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
  question(4, "Negative edge weights", 2100, "Why Dijkstra fails"),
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
  fake.lectures.push({
    id: lectureId,
    owner: owner.id,
    title: "Week 3 – Shortest paths",
    video_type: "video/webm",
    video_bytes: 4575,
    transcript_bytes: null,
    video_path: lectureId + "/video.webm",
    transcript_path: null,
    published_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
  });
  // Mirrors the select policy: only the lecture owner or an admin gets rows.
  const pulls = [];
  await page.route(supabaseUrl + "/rest/v1/lecture_questions*", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "*",
        },
      });
    const url = new URL(request.url());
    const token = request.headers().authorization?.replace("Bearer ", "");
    const user = fake.users.find((u) => "token-" + u.id === token);
    const lecture = fake.lectures.find(
      (l) => l.id === url.searchParams.get("lecture_id")?.replace("eq.", ""),
    );
    pulls.push({ user: user?.email, query: url.search });
    const allowed =
      lecture && (lecture.owner === user?.id || user?.role === "admin");
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = Number(url.searchParams.get("limit") ?? 1000);
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: allowed ? questions.slice(offset, offset + limit) : [],
    });
  });
  return { fake, pulls };
}

test("a professor opens insights for their lecture from Your lectures", async ({
  page,
}) => {
  const { pulls } = await setUp(page);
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
    "5 shared questions from 4 learners. Concepts and moments with fewer than 3 learners are hidden.",
  );
  await expect(page.locator("#topics > li")).toHaveText([
    /Dijkstra relaxation.*3 learners · 4 questions · 1 follow-up · mostly around 12:50/,
  ]);
  await expect(page.locator("#topics > li .tags li")).toHaveText([
    "Why relaxation can lower a distance ×2",
    "Example of a relaxation step ×2",
  ]);
  await expect(page.locator("#hidden-topics")).toHaveText(
    "1 further concept asked by fewer than 3 learners is hidden.",
  );
  await expect(page.locator("#timeline .column").first()).toBeAttached();
  await page.getByText("Show as table").click();
  // The lone negative-edges question leaves no trace at its moment.
  await expect(page.locator("#timeline-table")).not.toContainText("hidden");
  await expect(page.locator("#timeline .withheld")).toHaveCount(0);
  await expect(page.locator("#timeline-note")).toContainText(
    "Some moments are hidden because fewer than 3 learners asked then.",
  );
  await expect(page.locator("#axis-end")).toHaveText("last question 35:00");
  await page.getByRole("link", { name: "← Your lectures" }).click();
  await expect(page.locator("#professor-view")).toBeVisible();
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
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, "student@example.test");
  await page.goto("/#insights/" + lectureId);
  await expect(page.locator("#signed-in-role")).toHaveText("Student");
  await expect(page.locator("#insights-view")).toBeHidden();
  await expect(page.locator("#studio-view")).toBeVisible();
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
