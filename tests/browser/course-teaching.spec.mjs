import { test, expect } from "@playwright/test";
import { fakeSupabase, signIn, supabaseUrl } from "./fake-supabase.mjs";
test.use({ baseURL: "http://127.0.0.1:18788" });
test("professor grades a named answer and opens the separate anonymous report", async ({
  page,
}) => {
  const fake = await fakeSupabase(page, {
    users: [
      {
        email: "teacher@example.test",
        password: "synthetic-password",
        role: "professor",
      },
    ],
  });
  const owner = fake.users[0].id;
  let grade = null;
  await page.route(supabaseUrl + "/rest/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.split("/").pop();
    const tables = {
      courses: [{ id: "c", owner, title: "Algorithms" }],
      assignments: [
        { id: "a", owner, course_id: "c", title: "Problem set 3", week_no: 3 },
      ],
      subscriptions: [],
      submissions: [],
      list_submissions: [
        {
          id: "s",
          title: "Problem set 3",
          email: "learner@example.test",
          answer: "Compare the tentative costs.",
          grade,
        },
      ],
      assignment_usage: [
        {
          mode: "study",
          category: "why",
          help_level: "guiding_question",
          learner_count: 3,
        },
      ],
    };
    if (path !== "grade_submission" && !(path in tables))
      return route.fallback();
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "GET, POST, OPTIONS",
    };
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (path === "grade_submission") {
      grade = route.request().postDataJSON().new_grade;
      return route.fulfill({ status: 204, headers });
    }
    return route.fulfill({ json: tables[path], headers });
  });
  await page.goto("/#/courses");
  await signIn(page, "teacher@example.test");
  await expect(
    page.getByRole("link", { name: "Teaching", exact: true }),
  ).toHaveCount(0);
  await page.goto("/#/teach/assignments");
  await expect(
    page.getByRole("heading", { name: "Professor uploads" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Review queue" })).toBeHidden();
  await page.getByText("Courses and assignments", { exact: true }).click();
  await expect(page.getByText("Compare the tentative costs.")).toBeVisible();
  await page.getByLabel("Grade", { exact: true }).fill("A");
  await page.getByRole("button", { name: "Save grade" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Grade saved." }),
  ).toBeVisible();
  expect(grade).toBe("A");
  await page.getByRole("button", { name: "Anonymous help patterns" }).click();
  await page
    .getByRole("combobox", { name: "Assignment", exact: true })
    .selectOption("a");
  await expect(
    page.getByText("3 learners · study · guiding question · why"),
  ).toBeVisible();
  await expect(page.getByText(/learner@example.test/)).toHaveCount(0);
  await page.getByRole("button", { name: "Manage courses" }).click();
  await expect(page.getByLabel("Course title")).toBeVisible();
});

test("signed-out hosted guests can view the sample worksheet and see how to ask after signing in", async ({
  page,
}) => {
  await fakeSupabase(page, { users: [] });
  await page.goto("/#/courses");
  await page
    .getByRole("link", { name: /Algorithms and data structures/ })
    .click();
  await page.getByRole("link", { name: /Continue assignment/ }).click();
  await expect(
    page.getByRole("img", { name: "Shortest paths problem sheet" }),
  ).toBeVisible();
  await expect(
    page.getByText("Sign in to ask Lily about published worksheets."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Ask Lily", exact: true }),
  ).toHaveCount(0);
});
