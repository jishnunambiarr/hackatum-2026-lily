import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fakeSupabase, signIn, supabaseUrl } from "./fake-supabase.mjs";

test.use({ baseURL: "http://127.0.0.1:18788" });
const plan = JSON.parse(
  readFileSync(new URL("../fixtures/teaching-plan-v1.json", import.meta.url)),
);
const clip = fileURLToPath(
  new URL("../fixtures/lecture.webm", import.meta.url),
);
const headers = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
};
const audio = {
  headers: { ...headers, "content-type": "audio/mpeg" },
  body: Buffer.from("ID3"),
};

async function openStudio(
  page,
  speak,
  { mockAudio = true, whiteboard = false } = {},
) {
  const requests = [];
  await fakeSupabase(page, {
    users: [
      {
        email: "learner@example.test",
        password: "synthetic-password",
        role: "student",
      },
    ],
  });
  await page.route(supabaseUrl + "/functions/v1/teach", async (route) => {
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    const request = route.request().postDataJSON();
    if (request.type === "narrate") {
      requests.push(request);
      return speak(route);
    }
    expect(request.voice).toBe("elevenlabs");
    expect(request.whiteboard).toBe(whiteboard);
    return route.fulfill({
      headers,
      json: { plan, voiceGrants: ["grant-a", "grant-b"] },
    });
  });
  if (mockAudio)
    await page.addInitScript(() => {
      window.clips = [];
      window.Audio = class {
        constructor(url) {
          this.url = url;
          window.clips.push(this);
        }
        async play() {
          this.playing = true;
        }
        pause() {
          this.playing = false;
        }
        removeAttribute() {}
        load() {}
      };
    });
  await page.route("**/catalog.json", (route) =>
    route.fulfill({
      json: [
        {
          id: "voice-test",
          title: "Narration sample",
          course: "Test course",
          semester: "Test semester",
          poster: "/images/library.svg",
          source: "/narration-sample.webm",
          demo: false,
        },
      ],
    }),
  );
  await page.route("**/narration-sample.webm", (route) =>
    route.fulfill({ body: readFileSync(clip), contentType: "video/webm" }),
  );
  await page.goto("/#/library");
  await signIn(page, "learner@example.test");
  await expect(page.locator("#signed-in-role")).toHaveText("Student");
  await page.getByRole("link", { name: /Narration sample/ }).click();
  await expect
    .poll(() => page.locator("video").evaluate((video) => video.readyState))
    .toBeGreaterThanOrEqual(2);
  if (await page.locator("#lily-chat").isHidden())
    await page.locator("#lily-launcher").click();
  if (whiteboard)
    await page.getByRole("button", { name: "Explain on whiteboard" }).click();
  await page.locator("#question").fill("Explain A.");
  await page.locator("#ask").click();
  return requests;
}

test("ElevenLabs audio gates drawing steps and Stop silences the active clip", async ({
  page,
}) => {
  const requests = await openStudio(page, (route) => route.fulfill(audio), {
    whiteboard: true,
  });
  await expect(page.locator(".chat-message.lily").last()).toHaveText(
    plan.steps[0].narration,
  );
  await expect
    .poll(() => page.evaluate(() => window.clips[0]?.playing))
    .toBe(true);
  await expect(page.locator("#diagram .tl-shape").first()).toBeVisible();
  expect(requests).toEqual([
    { type: "narrate", text: plan.steps[0].narration, voiceGrant: "grant-a" },
  ]);

  await page.evaluate(() => window.clips[0].onended());
  await expect(page.locator(".chat-message.lily").last()).toHaveText(
    plan.steps[1].narration,
  );
  await expect
    .poll(() => page.evaluate(() => window.clips[1]?.playing))
    .toBe(true);
  expect(requests[1].voiceGrant).toBe("grant-b");
  await page.locator("#stop").click();
  expect(
    await page.evaluate(() =>
      window.clips.every((clip) => !clip.playing && clip.onended === null),
    ),
  ).toBe(true);
  await expect(page.locator("#stop")).toBeHidden();
});

test("a late voice response cannot resume a cancelled explanation", async ({
  page,
}) => {
  let release, record;
  const held = new Promise((resolve) => {
    record = resolve;
  });
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  await openStudio(page, async (route) => {
    record();
    await pending;
    await route.fulfill(audio).catch(() => {}); // The browser can cancel the request first.
  });
  await held;
  await expect(page.locator("#narration-status")).toContainText("Preparing");
  await page.locator("#stop").click();
  release();
  await expect(page.locator("#stop")).toBeHidden();
  await expect(page.locator("#narration-status")).toBeEmpty();
  await expect(page.locator("#board")).toBeHidden();
  expect(await page.evaluate(() => window.clips.length)).toBe(0);
});

test("a voice failure keeps the caption and manual advancement", async ({
  page,
}) => {
  const requests = await openStudio(page, (route) =>
    route.fulfill({ status: 502, headers }),
  );
  await expect(page.locator("#narration-status")).toContainText(
    "Audio unavailable",
  );
  await expect(page.locator(".chat-message.lily").last()).toHaveText(
    plan.steps[0].narration,
  );
  await page.locator("#next").click();
  await expect(page.locator(".chat-message.lily").last()).toHaveText(
    plan.steps[1].narration,
  );
  await expect.poll(() => requests.length).toBe(2);
});

test("the hosted browser plays a fetched audio blob and advances without Next", async ({
  page,
}) => {
  // A short synthetic WAV exercises the real browser media path and its CSP.
  const samples = 2400;
  const wav = Buffer.alloc(44 + samples, 128);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples, 40);

  const requests = await openStudio(
    page,
    (route) =>
      route.fulfill({
        headers: { ...headers, "content-type": "audio/wav" },
        body: wav,
      }),
    { mockAudio: false },
  );
  await expect(
    page.getByRole("button", { name: plan.check.choices[0], exact: true }),
  ).toBeVisible();
  expect(requests.map((request) => request.text)).toEqual(
    plan.steps.map((step) => step.narration),
  );
});
