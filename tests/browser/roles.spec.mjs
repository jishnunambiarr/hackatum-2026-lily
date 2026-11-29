import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { fakeSupabase, signIn, supabaseUrl } from "./fake-supabase.mjs";

test.use({ baseURL: "http://127.0.0.1:18788" });
const MiB = 1024 * 1024;
const clip = readFileSync(new URL("../fixtures/lecture.webm", import.meta.url));
const plan = JSON.parse(
  readFileSync(new URL("../fixtures/teaching-plan-v1.json", import.meta.url)),
);
const srt =
  "1\n00:00:00,000 --> 00:00:01,000\nVectors have direction\n\n2\n00:00:01,000 --> 00:00:02,000\nand length\n";
const video = (
  name = "Week 1.webm",
  buffer = clip,
  mimeType = "video/webm",
) => ({
  name,
  mimeType,
  buffer,
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "speechSynthesis", { value: undefined }),
  );
});

test("a new user onboards as a student and gets no professor tools", async ({
  page,
}) => {
  const fake = await fakeSupabase(page, {
    users: [{ email: "new@example.test", password: "synthetic-password" }],
  });
  await page.goto("/#/library");
  await signIn(page, "new@example.test");
  const onboarding = page.getByRole("form", { name: "Welcome to Lily" });
  await expect(onboarding).toBeVisible();
  await expect(page.locator("#ask")).toBeDisabled();
  await onboarding.getByRole("button", { name: "I'm a student" }).click();
  await expect(onboarding).toBeHidden();
  await expect(page.locator("#signed-in-role")).toHaveText("Student");
  expect(fake.users[0].role).toBe("student");
  await expect(
    page.getByRole("link", { name: "Lecture library" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Professor uploads" }),
  ).toBeHidden();
  await expect(page.locator("#upload-form")).toBeHidden();
  await expect(page.locator("#recording-grid a")).toHaveCount(6);
  // Typing the address does not open the professor page for a student.
  await page.goto("/#professor");
  await expect(page.locator("#professor-view")).toBeHidden();
  await expect(page.locator("#library-page")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Account", exact: true }).click();
  await expect(page.locator("#signed-in-role")).toHaveText("Student");
  await expect(onboarding).toBeHidden();
});

test("a professor uploads a lecture with a transcript that students can play and ask about", async ({
  page,
}) => {
  const fake = await fakeSupabase(page, {
    users: [
      {
        email: "prof@example.test",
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
  let questions = 0;
  await page.route(supabaseUrl + "/functions/v1/teach", (route) => {
    if (route.request().method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "*",
        },
      });
    questions++;
    expect(route.request().postDataJSON().frame).toMatch(/^\/9j\//);
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { plan },
    });
  });
  await page.goto("/#/library");
  await signIn(page, "prof@example.test");
  await page.getByRole("link", { name: "Professor uploads" }).click();
  await expect(
    page.getByRole("heading", { name: "Professor uploads" }),
  ).toBeVisible();
  await expect(page.locator("#storage-usage")).toHaveText(
    "Library storage: 0 KB of 900.0 MB used.",
  );
  await page.getByLabel("Title").fill("Week 1 – Vectors");
  await page.getByLabel("Video", { exact: true }).setInputFiles(video());
  await page.getByLabel("Transcript (optional)").setInputFiles({
    name: "week1.srt",
    mimeType: "",
    buffer: Buffer.from(srt),
  });
  await page.getByRole("button", { name: "Upload lecture" }).click();
  await expect(page.locator("#upload-status")).toHaveText(
    '"Week 1 – Vectors" is now in the lecture library.',
  );
  await expect(page.locator("#my-lectures")).toContainText("5 KB · captions");
  const [lecture] = fake.lectures;
  expect(lecture.published_at).toBeTruthy();
  expect(fake.objects.get(lecture.video_path).type).toBe("video/webm");
  expect(fake.objects.get(lecture.transcript_path).bytes.toString()).toBe(
    "WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nVectors have direction\n\n00:00:01.000 --> 00:00:02.000\nand length\n",
  );

  await page.getByRole("button", { name: "Account", exact: true }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, "student@example.test");
  await expect(page.locator("#library-page")).toBeVisible();
  await page.getByRole("link", { name: /Week 1 – Vectors/ }).click();
  await expect(
    page.getByRole("heading", { name: "Week 1 – Vectors" }),
  ).toBeVisible();
  await expect
    .poll(() => page.locator("video").evaluate((v) => v.videoWidth))
    .toBeGreaterThan(0);
  await expect
    .poll(() =>
      page
        .locator("video")
        .evaluate((v) => v.textTracks[0]?.cues?.[0]?.text ?? null),
    )
    .toBe("Vectors have direction");
  // The cross-origin frame must stay readable for Ask.
  if (await page.locator("#lily-chat").isHidden())
    await page.locator("#lily-launcher").click();
  await page.locator("#question").fill("What is a vector?");
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#ask").click();
  await expect(page.locator(".chat-message.lily")).toContainText(
    plan.steps[0].narration,
  );
  expect(questions).toBe(1);

  await page.getByRole("button", { name: "Account", exact: true }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.locator("#library-page")).toBeVisible();
  await expect(page.locator("#recording-grid a")).toHaveCount(6);
  await expect(page.locator("video")).toHaveCount(0);
});

test("uploads the player cannot use or the budget cannot hold are refused and leave nothing behind", async ({
  page,
}, testInfo) => {
  // Large buffers are passed by path rather than over the Playwright protocol.
  const huge = testInfo.outputPath("huge.webm");
  writeFileSync(huge, Buffer.concat([clip, Buffer.alloc(60 * MiB)]));
  const fake = await fakeSupabase(page, {
    users: [
      {
        email: "prof@example.test",
        password: "synthetic-password",
        role: "professor",
      },
    ],
    usedBytes: 900 * MiB - 1024,
  });
  await page.goto("/#professor");
  await signIn(page, "prof@example.test");
  await expect(page.locator("#professor-view")).toBeVisible();
  const status = page.locator("#upload-status");
  const upload = page.getByRole("button", { name: "Upload lecture" });
  const cases = [
    [
      video("lecture.mov", clip, "video/quicktime"),
      null,
      "Choose an .mp4 or .webm video",
    ],
    [huge, null, "This video is 60.0 MB. Videos must be 50 MB or smaller"],
    [
      video("notes.mp4", Buffer.from("not a video"), ""),
      null,
      "This file isn't a real .mp4 video",
    ],
    [
      video(),
      {
        name: "notes.vtt",
        mimeType: "",
        buffer: Buffer.from("00:00.000 --> 00:01.000\nHi"),
      },
      'This .vtt transcript must start with a "WEBVTT" line.',
    ],
    [
      video(),
      {
        name: "notes.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("hello"),
      },
      "Choose a .vtt or .srt transcript.",
    ],
    [
      video(),
      null,
      "The lecture library is full. Each upload needs 50 MB free while it uploads.",
    ],
  ];
  for (const [file, transcript, message] of cases) {
    await page.getByLabel("Video", { exact: true }).setInputFiles(file);
    await page
      .getByLabel("Transcript (optional)")
      .setInputFiles(transcript ?? []);
    await upload.click();
    await expect(status).toContainText(message);
    await expect(upload).toBeEnabled();
  }
  expect(fake.lectures).toEqual([]);
  expect(fake.objects.size).toBe(0);
});

test("an admin changes another user's role but not their own", async ({
  page,
}) => {
  const fake = await fakeSupabase(page, {
    users: [
      {
        email: "admin@example.test",
        password: "synthetic-password",
        role: "admin",
      },
      {
        email: "student@example.test",
        password: "synthetic-password",
        role: "student",
      },
    ],
  });
  await page.goto("/#/library");
  await signIn(page, "admin@example.test");
  await expect(page.locator("#signed-in-role")).toHaveText("Admin");
  await expect(
    page.getByRole("link", { name: "Professor uploads" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Admin settings" }).click();
  await expect(page.getByLabel("Role for admin@example.test")).toBeDisabled();
  await page
    .getByLabel("Role for student@example.test")
    .selectOption("professor");
  await expect(page.locator("#admin-status")).toHaveText(
    "student@example.test is now professor.",
  );
  expect(fake.users[1].role).toBe("professor");
  await page.getByRole("button", { name: "Account", exact: true }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.locator("#admin-view")).toBeHidden();
  await expect(page.getByRole("link", { name: "Admin settings" })).toBeHidden();
});

test("signing out while a lecture is still opening never shows it", async ({
  page,
}) => {
  const fake = await fakeSupabase(page, {
    users: [
      {
        email: "student@example.test",
        password: "synthetic-password",
        role: "student",
      },
    ],
  });
  const id = "00000000-0000-4000-9000-000000000099";
  fake.lectures.push({
    id,
    owner: fake.users[0].id,
    title: "Private lecture",
    video_type: "video/webm",
    video_bytes: clip.length,
    transcript_bytes: null,
    video_path: id + "/video.webm",
    transcript_path: null,
    published_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
  });
  fake.objects.set(id + "/video.webm", { bytes: clip, type: "video/webm" });
  let held;
  const pending = new Promise((resolve) => (held = resolve));
  await page.route(supabaseUrl + "/storage/v1/object/sign/**", (route) =>
    route.request().method() === "POST" ? held(route) : route.fallback(),
  );
  await page.goto("/#/library");
  await signIn(page, "student@example.test");
  await page.getByRole("link", { name: /Private lecture/ }).click();
  const signing = await pending;
  await page.getByRole("button", { name: "Account", exact: true }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  const signed = page.waitForResponse("**/object/sign/**");
  await signing.fallback();
  await signed;
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 200)));
  await expect(page.locator("video")).toHaveCount(0);
  await expect(page.locator("#library-page")).toBeVisible();
  await expect(page.locator("#lecture-page")).toBeHidden();
});

test("a failed file removal keeps the lecture so deleting can be retried", async ({
  page,
}) => {
  const fake = await fakeSupabase(page, {
    users: [
      {
        email: "prof@example.test",
        password: "synthetic-password",
        role: "professor",
      },
    ],
  });
  const id = "00000000-0000-4000-9000-000000000077";
  fake.lectures.push({
    id,
    owner: fake.users[0].id,
    title: "Week 2",
    video_type: "video/webm",
    video_bytes: clip.length,
    transcript_bytes: 40,
    video_path: id + "/video.webm",
    transcript_path: id + "/captions.vtt",
    published_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
  });
  fake.objects.set(id + "/video.webm", { bytes: clip, type: "video/webm" });
  fake.objects.set(id + "/captions.vtt", {
    bytes: Buffer.alloc(40),
    type: "text/vtt",
  });
  fake.failRemovals.add("lecture-captions");
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/#professor");
  await signIn(page, "prof@example.test");
  const remove = page.getByRole("button", { name: "Delete Week 2" });
  await remove.click();
  await expect(page.locator("#upload-status")).toHaveText(
    "Could not remove the lecture's files. Try deleting it again.",
  );
  expect(fake.lectures).toHaveLength(1);
  expect(fake.objects.has(id + "/captions.vtt")).toBe(true);
  await remove.click();
  await expect(page.locator("#upload-status")).toHaveText("Lecture deleted.");
  expect(fake.lectures).toHaveLength(0);
  expect(fake.objects.size).toBe(0);
});
