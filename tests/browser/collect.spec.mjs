// The viewing collector on a plain <video>, with no app around it (#31, 3.2).
import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

const origin = "http://collect.test";
const eventsUrl = "https://lily-test.supabase.co/functions/v1/events";
const lectureId = "11111111-1111-4111-8111-111111111111";
const files = {
  "/collect.js": {
    body: readFileSync(new URL("../../worker/web/collect.js", import.meta.url)),
    contentType: "text/javascript",
  },
  "/lecture.webm": {
    body: readFileSync(new URL("../fixtures/lecture.webm", import.meta.url)),
    contentType: "video/webm",
  },
  "/": {
    body: `<!doctype html><meta charset="utf-8"><video id="v" src="/lecture.webm" muted playsinline></video>`,
    contentType: "text/html",
  },
};

async function setUp(page, { status = () => 202 } = {}) {
  const batches = [];
  await page.route(origin + "/**", (route) => {
    const file = files[new URL(route.request().url()).pathname];
    if (!file) return route.fulfill({ status: 404 });
    // Serve byte ranges, or the browser cannot seek the video.
    const range = /bytes=(\d+)-(\d*)/.exec(
      route.request().headers().range ?? "",
    );
    if (!range) return route.fulfill(file);
    const start = Number(range[1]);
    const end = range[2] ? Number(range[2]) : file.body.length - 1;
    return route.fulfill({
      status: 206,
      contentType: file.contentType,
      headers: {
        "accept-ranges": "bytes",
        "content-range": `bytes ${start}-${end}/${file.body.length}`,
      },
      body: file.body.subarray(start, end + 1),
    });
  });
  await page.route(eventsUrl, (route) => {
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "POST, OPTIONS",
    };
    const request = route.request();
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    batches.push({
      body: request.postDataJSON(),
      authorization: request.headers().authorization,
    });
    return route.fulfill({
      status: status(batches.length),
      headers,
      json: {},
    });
  });
  await page.goto(origin + "/");
  await page.evaluate(
    async ({ eventsUrl, lectureId }) => {
      const { collectWatch } = await import("/collect.js");
      const video = document.getElementById("v");
      await new Promise((resolve) =>
        video.readyState >= 1
          ? resolve()
          : video.addEventListener("loadedmetadata", resolve, { once: true }),
      );
      window.video = video;
      // Waits until playback reaches a position, without guessing timings.
      window.reach = async (sec) => {
        while (video.currentTime < sec)
          await new Promise((r) => setTimeout(r, 50));
      };
      window.start = (options = {}) => {
        window.stop = collectWatch(video, {
          lectureId,
          target: {
            url: eventsUrl,
            headers: () => ({
              apikey: "sb_publishable_test",
              authorization: "Bearer eySynthetic.session.token",
            }),
          },
          ...options,
        });
      };
    },
    { eventsUrl, lectureId },
  );
  return batches;
}

const spans = (batches) =>
  batches.flatMap((b) => b.body.events).map((e) => [e.at, e.to]);

test("playback, a seek and the end become spans sent when the player stops", async ({
  page,
}) => {
  const batches = await setUp(page);
  await page.evaluate(async () => {
    window.start();
    await video.play();
    await reach(1.6);
    video.pause();
    // Jump back and watch to the end.
    video.currentTime = 0.5;
    await new Promise((r) =>
      video.addEventListener("seeked", r, { once: true }),
    );
    await video.play();
    await new Promise((r) =>
      video.addEventListener("ended", r, { once: true }),
    );
  });
  // Nothing is sent until a flush.
  expect(batches).toHaveLength(0);
  const duration = await page.evaluate(() => video.duration);
  await page.evaluate(() => window.stop());
  await expect.poll(() => batches.length).toBe(1);
  const [batch] = batches;
  expect(batch.authorization).toBe("Bearer eySynthetic.session.token");
  expect(batch.body.v).toBe(1);
  const [first, second] = batch.body.events;
  expect(first).toMatchObject({
    v: 1,
    type: "watch_span",
    surface: { kind: "lecture", id: lectureId },
  });
  expect(first.sessionId).toBe(second.sessionId);
  expect(first.at).toBe(0);
  expect(first.to).toBeGreaterThanOrEqual(1.2);
  expect(first.to).toBeLessThan(2.5);
  expect(second.at).toBe(0.5);
  expect(second.to).toBeCloseTo(duration, 0);
  // Only positions and the session: no account, question or page content.
  expect(Object.keys(first).sort()).toEqual(
    ["at", "occurredAt", "sessionId", "surface", "to", "type", "v"].sort(),
  );
});

test("hiding the page sends what was watched so far", async ({ page }) => {
  const batches = await setUp(page);
  await page.evaluate(async () => {
    window.start();
    await video.play();
    await reach(1.5);
    window.dispatchEvent(new PageTransitionEvent("pagehide"));
  });
  await expect.poll(() => batches.length).toBe(1);
  const [[at, to]] = spans(batches);
  expect(at).toBe(0);
  expect(to).toBeGreaterThanOrEqual(1);
});

test("spans under a second are dropped and a server error is retried", async ({
  page,
}) => {
  const batches = await setUp(page, {
    status: (n) => (n === 1 ? 503 : 202),
  });
  await page.evaluate(async () => {
    window.start({ flushEvery: 700 });
    await video.play();
    await reach(0.4);
    video.pause(); // 0.4 s: too short to count
    await video.play();
    await reach(2.6);
  });
  // The first periodic batch fails; the next one sends it again.
  await expect.poll(() => batches.length).toBeGreaterThanOrEqual(2);
  await page.evaluate(() => window.stop());
  const failed = spans([batches[0]]);
  const later = spans(batches.slice(1));
  expect(failed.length).toBeGreaterThan(0);
  for (const s of failed) expect(later).toContainEqual(s);
  for (const [at, to] of spans(batches))
    expect(Math.round((to - at) * 10)).toBeGreaterThanOrEqual(10);
});
