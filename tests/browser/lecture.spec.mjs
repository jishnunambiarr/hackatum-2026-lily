import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const clip = fileURLToPath(
  new URL("../fixtures/lecture.webm", import.meta.url),
);
const plan = JSON.parse(
  readFileSync(new URL("../fixtures/teaching-plan-v1.json", import.meta.url)),
);
const mark = { kind: "circle", x1: 0.2, y1: 0.3, x2: 0.5, y2: 0.6 };
const opening = { narration: "Look at the blue box.", commands: [], mark };
const response = {
  json: { plan: { ...plan, steps: [opening, ...plan.steps] } },
};

test.beforeEach(async ({ page }) => {
  // Exercise manual advancement deterministically even on machines with installed voices.
  await page.addInitScript(() =>
    Object.defineProperty(window, "speechSynthesis", {
      value: undefined,
      configurable: true,
    }),
  );
  await page.goto("/");
});
async function selectClip(page) {
  await page.locator("#file").setInputFiles(clip);
  await expect
    .poll(() => page.locator("video").evaluate((v) => v.readyState))
    .toBeGreaterThanOrEqual(2);
}
async function hasInk(page) {
  return page.locator("#ink").evaluate((canvas) =>
    canvas
      .getContext("2d")
      .getImageData(0, 0, canvas.width, canvas.height)
      .data.some((value) => value !== 0),
  );
}

test("upload a library lecture and open it after reload", async ({ page }) => {
  await page.getByText("Instructor upload").click();
  await page.locator("#upload").setInputFiles(clip);
  await expect(page.getByText("Lecture added to the library.")).toBeVisible();
  await page.reload();
  await expect(
    page.locator("#library option").filter({ hasText: "lecture.webm" }),
  ).toHaveCount(1);
  await page.locator("#library").selectOption({ label: "lecture.webm" });
  await expect(
    page.getByRole("heading", { name: "lecture.webm" }),
  ).toBeVisible();
  await expect
    .poll(() => page.locator("video").evaluate((v) => v.videoWidth))
    .toBeGreaterThan(0);
});

test("consented frame gets inline ink, a whiteboard, a quiz and a clean return to playback", async ({
  page,
}) => {
  const submissions = [];
  await page.route("**/teach", (route) => {
    submissions.push(route.request().postDataJSON());
    return route.fulfill(response);
  });
  await selectClip(page);
  await page.locator("#question").fill("What does the box mean?");
  await expect(page.getByRole("button", { name: "Ask Lily" })).toBeDisabled();
  expect(submissions).toHaveLength(0);
  await page.locator("#grant").check();
  await page.locator("#ask").click();
  await expect(page.locator("#caption")).toHaveText(opening.narration);
  expect(submissions[0].frame).toMatch(/^\/9j\//);
  await expect.poll(() => hasInk(page)).toBe(true);
  await expect(page.locator("#board")).toBeHidden();
  for (const step of plan.steps) {
    await page.locator("#next").click();
    await expect(page.locator("#caption")).toHaveText(step.narration);
  }
  await expect(page.locator("#diagram")).toBeVisible();
  await page.locator("#next").click();
  await page.getByRole("button", { name: "B", exact: true }).click();
  await expect(page.getByText("Correct.", { exact: true })).toBeVisible();
  await page.locator("#resume").click();
  await expect(page.locator("#board")).toBeHidden();
  await expect(page.locator("#quiz")).toBeEmpty();
  expect(await hasInk(page)).toBe(false);
});

test("replacing a lecture aborts the pending explanation and requires fresh consent", async ({
  page,
}) => {
  let intercept;
  const pending = new Promise((resolve) => {
    intercept = resolve;
  });
  await page.route("**/teach", (route) => intercept(route));
  await selectClip(page);
  await page.locator("#grant").check();
  await page.locator("#question").fill("Explain");
  await page.locator("#ask").click();
  const request = await pending;
  await selectClip(page);
  await request.fulfill(response);
  await expect(page.locator("#caption")).toBeEmpty();
  await expect(page.locator("#grant")).not.toBeChecked();
  await expect(page.locator("#ask")).toBeDisabled();
  expect(await hasInk(page)).toBe(false);
});

test("Stop cancels narration and a follow-up keeps only the presented steps", async ({
  page,
}) => {
  await page.evaluate(() => {
    window.voicesForTest = [];
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        speak(utterance) {
          window.voicesForTest.push(utterance);
        },
        cancel() {
          window.cancellations = (window.cancellations ?? 0) + 1;
        },
      },
      configurable: true,
    });
  });
  const submissions = [];
  await page.route("**/teach", (route) => {
    submissions.push(route.request().postDataJSON());
    const nextPlan =
      submissions.length === 1
        ? plan
        : {
            ...plan,
            steps: [
              {
                narration: "Revisit A.",
                commands: [{ type: "highlight", id: "a" }],
              },
            ],
          };
    return route.fulfill({ json: { plan: nextPlan } });
  });
  await selectClip(page);
  await page.locator("#grant").check();
  await page.locator("#question").fill("Draw a diagram.");
  await page.locator("#ask").click();
  await expect(page.locator("#diagram")).toHaveAccessibleName("A");
  const before = await page.evaluate(() => window.cancellations);
  await page.locator("#stop").click();
  await page.evaluate(() => window.voicesForTest[0].onend());
  expect(await page.evaluate(() => window.cancellations)).toBeGreaterThan(
    before,
  );
  await expect(page.locator("#caption")).toContainText("Stopped");
  await page.locator("#question").fill("Explain A again.");
  await page.locator("#ask").click();
  await expect.poll(() => submissions.length).toBe(2);
  expect(submissions[1].board.nodes.map((node) => node.id)).toEqual(["a"]);
  expect(submissions[1].history).toEqual([
    "Student: Draw a diagram.",
    "Lily: Start at A.",
  ]);
});

test("sharing with the instructor is opt-in and only offered for library lectures", async ({
  page,
}) => {
  const submissions = [];
  await page.route("**/teach", (route) => {
    submissions.push(route.request().postDataJSON());
    return route.fulfill(response);
  });
  await selectClip(page);
  await expect(page.locator("#share")).toBeHidden();
  await expect(page.locator("#insights-link")).toBeHidden();

  await page.getByText("Instructor upload").click();
  await page.locator("#upload").setInputFiles(clip);
  await expect(page.getByText("Lecture added to the library.")).toBeVisible();
  const lectureId = await page
    .locator("#library option")
    .filter({ hasText: "lecture.webm" })
    .first()
    .getAttribute("value");
  await page.locator("#library").selectOption(lectureId);
  await expect
    .poll(() => page.locator("video").evaluate((v) => v.readyState))
    .toBeGreaterThanOrEqual(2);
  await expect(page.locator("#insights-link")).toHaveAttribute(
    "href",
    "/insights#" + lectureId,
  );
  await page.locator("#grant").check();
  await expect(page.locator("#share")).not.toBeChecked();
  await page.locator("#question").fill("What does the box mean?");
  await page.locator("#ask").click();
  await expect.poll(() => submissions.length).toBe(1);
  expect(submissions[0].insights).toBeUndefined();
  expect(submissions[0].lectureId).toBeUndefined();

  await page.locator("#share").check();
  await page.locator("#question").fill("And the arrow?");
  await page.locator("#ask").click();
  await expect.poll(() => submissions.length).toBe(2);
  expect(submissions[1]).toMatchObject({ insights: true, lectureId });
  expect(submissions[1].sessionId).toMatch(/^[0-9a-f-]{36}$/);
  expect(Number.isFinite(submissions[1].atSec)).toBe(true);
});

test("the instructor dashboard ranks concepts and hides small groups", async ({
  page,
}) => {
  const id = "11111111-1111-4111-8111-111111111111";
  await page.route("**/lectures", (route) =>
    route.fulfill({ json: [{ id, title: "Week 3 – Graphs" }] }),
  );
  await page.route(`**/lectures/${id}/insights`, (route) =>
    route.fulfill({
      json: {
        lecture: { id, title: "Week 3 – Graphs" },
        minLearners: 3,
        withheld: false,
        questions: 9,
        learners: 5,
        topics: [
          {
            topic: "Dijkstra relaxation",
            learners: 4,
            questions: 6,
            followUps: 2,
            typicalSec: 754,
            tags: [
              { tag: "Why relaxation can lower a distance", count: 3 },
              { tag: "Example of a relaxation step", count: 1 },
            ],
          },
          {
            topic: null,
            learners: 3,
            questions: 3,
            followUps: 0,
            typicalSec: 80,
          },
        ],
        hiddenTopics: 1,
        timeline: {
          bucketSec: 60,
          buckets: [
            { startSec: 0, questions: 3, learners: 3 },
            { startSec: 60, questions: null, learners: null, withheld: true },
            { startSec: 120, questions: 6, learners: 4 },
          ],
        },
      },
    }),
  );
  await page.goto("/insights#" + id);
  await expect(
    page.getByRole("heading", { name: "Week 3 – Graphs" }),
  ).toBeVisible();
  await expect(page.locator("#topics > li")).toHaveText([
    /Dijkstra relaxation.*4 learners · 6 questions · 2 follow-ups · mostly around 12:34/,
    /Untagged.*3 learners/,
  ]);
  await expect(
    page.locator("#topics > li").first().locator(".tags li"),
  ).toHaveText([
    "Why relaxation can lower a distance ×3",
    "Example of a relaxation step",
  ]);
  await expect(page.locator("#hidden-topics")).toContainText(
    "1 further concept",
  );
  await expect(page.locator("#timeline .column")).toHaveCount(3);
  await expect(page.locator("#timeline")).toHaveAccessibleName(
    /Busiest moments: 2:00/,
  );
  await page.getByText("Show as table").click();
  await expect(page.locator("#timeline-table tr").nth(1)).toContainText(
    "hidden",
  );
});
