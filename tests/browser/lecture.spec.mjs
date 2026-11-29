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

let publishedId;
test.beforeEach(async ({ page, request }) => {
  const uploaded = await request.post("/lectures", {
    headers: {
      origin: "http://127.0.0.1:18787",
      "x-lily-client": "lecture-web",
      "content-type": "video/webm",
      "x-lecture-name": "Synthetic lecture",
    },
    data: readFileSync(clip),
  });
  expect(uploaded.status()).toBe(201);
  publishedId = (await uploaded.json()).id;
  // Exercise manual advancement deterministically even on machines with installed voices.
  await page.addInitScript(() =>
    Object.defineProperty(window, "speechSynthesis", {
      value: undefined,
      configurable: true,
    }),
  );
  await page.goto("/#/library");
});
async function selectClip(page) {
  await page.goto("/#/library");
  await expect(page.locator("#library-page")).toBeVisible();
  await page.locator(`a[href="#/lecture/${publishedId}"]`).click();
  await expect
    .poll(() => page.locator("video").evaluate((v) => v.readyState))
    .toBeGreaterThanOrEqual(2);
}
test("the sample slide sends only its illustration and continues to a playable lecture", async ({
  page,
}) => {
  const requests = [];
  const dialogs = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.type());
    return dialog.dismiss();
  });
  await page.route("**/teach", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill(response);
  });
  await page.getByRole("link", { name: "Try a sample slide" }).click();
  await expect(
    page.getByRole("heading", { name: "Testing a model on new data" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ask Lily", exact: true }).click();
  await expect(page.getByText(/^Sending shares/)).toHaveCount(0);
  const expectedFrame = await page
    .locator(".sample-slide-frame img")
    .evaluate((img) => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext("2d").drawImage(img, 0, 0);
      return canvas.toDataURL("image/jpeg", 0.78).split(",")[1];
    });
  await page
    .getByRole("textbox", { name: "Message Lily" })
    .fill("Why test on a new cat?");
  expect(requests).toHaveLength(0);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator(".chat-message.lily")).toContainText(
    opening.narration,
  );
  expect(requests[0]).toMatchObject({
    authorized: true,
    frame: expectedFrame,
    history: [],
  });
  expect(requests[0]).not.toHaveProperty("context");
  await expect
    .poll(() =>
      page
        .locator(".sample-slide-frame canvas")
        .evaluate((canvas) =>
          canvas
            .getContext("2d")
            .getImageData(0, 0, canvas.width, canvas.height)
            .data.some(Boolean),
        ),
    )
    .toBe(true);

  await page
    .getByRole("link", { name: "Continue to Synthetic lecture" })
    .click();
  await expect
    .poll(() => page.locator("video").evaluate((video) => video.readyState))
    .toBeGreaterThanOrEqual(2);
  await expect(page.locator("#messages")).toBeEmpty();
  await page
    .getByRole("textbox", { name: "Message Lily" })
    .fill("What is on screen?");
  await expect(page.getByText(/^Sending shares/)).toHaveCount(0);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect.poll(() => requests.length).toBe(2);
  expect(requests[1].frame).not.toBe(expectedFrame);
  expect(requests[1].history).toEqual([]);
  expect(dialogs).toEqual([]);
});

test("semester, course and search filters lead to honest demo pages and recoverable empty results", async ({
  page,
}) => {
  await page.route("**/lectures", (route) => route.fulfill({ json: [] }));
  await page.reload();
  await expect(page.locator("#recording-grid a")).toHaveCount(6);
  await expect(page.locator('input[type="file"]:visible')).toHaveCount(0);
  await expect(page.locator("#lecture-page")).toBeHidden();
  await page
    .getByLabel("Semester", { exact: true })
    .selectOption("Summer 2026");
  await expect(page.locator("#recording-grid a")).toHaveCount(1);
  await page
    .getByLabel("Semester", { exact: true })
    .selectOption("Winter 2026/27");
  await page.getByRole("button", { name: /^Linear Algebra/ }).click();
  await expect(page.locator("#recording-grid a")).toHaveCount(1);
  await page.getByRole("searchbox").fill("no-such-topic");
  await expect(
    page.getByRole("heading", { name: "No lectures found" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByRole("searchbox").fill("entropy");
  const card = page.locator("#recording-grid a");
  await expect(card).toHaveCount(1);
  await card.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Recording coming soon" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  expect(await page.locator("video").getAttribute("src")).toBeNull();
  await page.goBack();
  await expect(page.getByRole("searchbox")).toHaveValue("entropy");
  await expect(page.locator("#recording-grid a")).toHaveCount(1);
});

test("catalog failure supports retry and unknown lecture links return to the library", async ({
  page,
}) => {
  await page.route("**/catalog.json", (route) =>
    route.fulfill({ status: 503, json: {} }),
  );
  await page.reload();
  await expect(page.locator("#library-status")).toContainText("Could not load");
  await page.unroute("**/catalog.json");
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.locator("#recording-grid a").first()).toBeVisible();
  await page.goto("/#/lecture/missing");
  await expect(
    page.getByText("This lecture is not available. Choose another recording."),
  ).toBeVisible();
  await expect(page.locator("#lecture-page")).toBeHidden();
});

async function mockRecognition(page) {
  await page.addInitScript(() => {
    window.recognitions = [];
    window.SpeechRecognition = class {
      constructor() {
        window.recognitions.push(this);
      }
      start() {
        this.onstart?.();
      }
      stop() {
        this.stopped = true;
      }
      abort() {
        this.aborted = true;
      }
      result(transcript, final = true) {
        const result = [{ transcript }];
        result.isFinal = final;
        this.onresult?.({ results: [result] });
      }
    };
  });
  await page.reload();
}

test("floating Lily opens an empty chat and stays accessible on mobile and lecture pages", async ({
  page,
}) => {
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.locator("#lily-launcher")).toBeVisible();
    await page.locator("#lily-launcher").click();
    await expect(page.getByRole("dialog", { name: "Lily chat" })).toBeVisible();
    await expect(page.locator("#messages")).toBeEmpty();
    await expect(page.locator("#question")).toBeFocused();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.keyboard.press("Escape");
    await expect(page.locator("#lily-chat")).toBeHidden();
  }
  await page.goto("/#/lecture/demo-ai");
  await expect(page.locator("#lily-launcher")).toBeVisible();
  await expect(page.locator("#board")).toBeHidden();
  await expect(page.locator("#quiz")).toHaveCount(0);
  await expect(page.locator("#next")).toBeHidden();
});

test("default tutoring keeps annotations and the quiz without opening the whiteboard", async ({
  page,
}) => {
  const requests = [];
  await page.route("**/teach", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill(response);
  });
  await selectClip(page);
  await page.locator("#lily-launcher").click();
  await page.locator("#question").fill("Explain this");
  expect(requests).toHaveLength(0);
  await page.locator("#ask").click();
  await expect(page.locator(".chat-message.lily")).toContainText(
    opening.narration,
  );
  await expect(page.locator(".chat-message.lily img")).toHaveAttribute(
    "src",
    "/images/lily.png",
  );
  expect(requests[0]).toMatchObject({
    authorized: true,
    question: "Explain this",
    whiteboard: false,
    board: { nodes: [], arrows: [] },
  });
  expect(requests[0].frame).toMatch(/^\/9j\//);
  await expect
    .poll(() =>
      page.locator("#ink").evaluate((ink) =>
        ink
          .getContext("2d")
          .getImageData(0, 0, ink.width, ink.height)
          .data.some((value) => value !== 0),
      ),
    )
    .toBe(true);
  await expect(page.locator("#board")).toBeHidden();
  for (const step of plan.steps) {
    await page.getByRole("button", { name: "Next step" }).click();
    await expect(page.locator(".chat-message.lily").last()).toContainText(
      step.narration,
    );
    await expect(page.locator("#board")).toBeHidden();
  }
  await page.getByRole("button", { name: "Next step" }).click();
  await page
    .getByRole("button", {
      name: plan.check.choices[plan.check.answer],
      exact: true,
    })
    .click();
  await expect(page.locator("#quiz")).toContainText("Correct.");
  await page.locator("#video").evaluate((video) => {
    video.currentTime = Math.min(0.5, video.duration / 2);
  });
  await expect(page.locator("#messages")).toBeEmpty();
  await page.locator("#question").fill("Explain this frame.");
  expect(requests).toHaveLength(1);
  await page.locator("#ask").click();
  await expect.poll(() => requests.length).toBe(2);
  expect(requests[1]).toMatchObject({
    authorized: true,
    question: "Explain this frame.",
  });
  await page.getByRole("link", { name: "Back to lecture library" }).click();
  await expect(page.locator("#messages")).toBeEmpty();
});

test("Cmd K records from the library, finishes into a draft, and Escape rejects late speech", async ({
  page,
}) => {
  await mockRecognition(page);
  await expect(
    page.getByRole("button", { name: "Refresh", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator("#recording-grid a").first()).toBeVisible();
  await page.keyboard.press("Meta+k");
  await expect(page.locator("#voice-overlay")).toBeVisible();
  await expect(page.locator("#lily-chat")).toBeHidden();
  await page.evaluate(() => window.recognitions[0].result("What is entropy?"));
  await page.keyboard.press("Meta+k");
  await page.evaluate(() => window.recognitions[0].onend());
  await expect(page.locator("#voice-overlay")).toBeHidden();
  await expect(page.locator("#lily-chat")).toBeVisible();
  await expect(page.locator("#question")).toHaveValue("What is entropy?");
  await page.keyboard.press("Control+k");
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    window.recognitions[1].result("stale");
    window.recognitions[1].onend();
  });
  await expect(page.locator("#question")).toHaveValue("What is entropy?");
  expect(await page.evaluate(() => window.recognitions[1].aborted)).toBe(true);
  await page.keyboard.press("Control+k");
  await page.evaluate(() =>
    window.recognitions[2].onerror({ error: "not-allowed" }),
  );
  await expect(page.locator("#voice-status")).toContainText("denied");
  await expect(page.locator("#question")).toBeEditable();
});

test("closing chat cancels pending answers", async ({ page }) => {
  await selectClip(page);
  let resolveRequest;
  const pending = new Promise((resolve) => (resolveRequest = resolve));
  await page.route("**/teach", (route) => resolveRequest(route));
  await page.locator("#lily-launcher").click();
  await page.locator("#question").fill("Why?");
  await page.locator("#ask").click();
  const request = await pending;
  await page.locator("#close-chat").click();
  await request.fulfill(response);
  await expect(page.locator(".chat-message.lily")).toHaveCount(0);
  await expect(page.locator("#lily-character")).toHaveAttribute(
    "data-state",
    "idle",
  );
});

test("a live voice question can request a whiteboard and Escape cancels a pending send", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await mockRecognition(page);
  await selectClip(page);
  await page.evaluate(() => {
    window.sawBoardMotion = false;
    const observer = new MutationObserver((records) => {
      if (
        records.some(
          ({ target, oldValue }) =>
            target.matches(".board-lily") &&
            target.style.transform &&
            (!target.hidden || oldValue === null),
        )
      ) {
        window.sawBoardMotion = true;
        observer.disconnect();
      }
    });
    observer.observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden"],
      attributeOldValue: true,
    });
  });
  const questions = [];
  await page.route("**/teach", (route) => {
    questions.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        plan: { ...plan, steps: plan.steps.map((step) => ({ ...step, mark })) },
      },
    });
  });
  await page.locator("#lily-launcher").click();
  await page.getByRole("button", { name: "Explain on whiteboard" }).click();
  await expect(page.locator("#diagram")).toBeVisible();
  await expect(page.locator("#diagram .tl-shape")).toHaveCount(0);
  await page.getByRole("button", { name: "Close chat" }).click();
  await expect(page.locator("#lily-chat")).toBeHidden();
  await page.keyboard.press("Meta+k");
  await page.evaluate(() => window.recognitions[0].result("Explain", false));
  await expect(page.locator("#voice-preview")).toBeVisible();
  await expect(page.locator("#voice-preview")).toHaveText("Explain");
  await expect(page.locator("#lily-chat")).toBeHidden();
  await expect(page.getByText(/^Sending shares/)).toHaveCount(0);
  await expect(page.getByText("Enter to send · Esc to cancel")).toBeVisible();
  expect(questions).toHaveLength(0);
  await page.keyboard.press("Enter");
  expect(questions).toHaveLength(0);
  await page.evaluate(() => {
    const rec = window.recognitions[0];
    rec.result("Explain entropy.");
    rec.onend();
    rec.onend();
  });
  await expect(page.locator("#diagram .tl-shape").first()).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.sawBoardMotion))
    .toBe(true);
  const handle = page.getByRole("button", { name: "Move whiteboard" });
  const rect = await handle.boundingBox();
  await page.mouse.move(rect.x + 20, rect.y + 12);
  await page.mouse.down();
  await page.mouse.move(rect.x + 55, rect.y - 20);
  await page.mouse.up();
  expect((await handle.boundingBox()).x).toBeGreaterThan(rect.x + 30);
  await handle.press("ArrowRight");
  expect((await handle.boundingBox()).x).toBeGreaterThan(rect.x + 46);
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 375, height: 667 });
  await expect
    .poll(() =>
      page
        .locator("#board")
        .evaluate((board) => board.getBoundingClientRect().right),
    )
    .toBeLessThanOrEqual(375);
  await expect(handle).toBeInViewport();
  await page.setViewportSize(viewport);
  expect(
    await page
      .locator("#ink")
      .evaluate((c) =>
        c
          .getContext("2d")
          .getImageData(0, 0, c.width, c.height)
          .data.some(Boolean),
      ),
  ).toBe(false);
  expect(questions[0]).toMatchObject({
    question: "Explain entropy.",
    whiteboard: true,
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Next step" }).click();
  await expect(page.locator("#diagram .tl-shape")).toHaveCount(3);
  await expect(page.locator(".board-lily")).toBeHidden();
  await page.keyboard.press("Control+k");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    window.recognitions[1].result("Discard");
    window.recognitions[1].onend();
  });
  await expect(page.locator("#voice-overlay")).toBeHidden();
  expect(questions).toHaveLength(1);
  await page.getByRole("button", { name: "Clear whiteboard" }).click();
  await expect(page.locator("#diagram")).toBeVisible();
  await expect(page.locator("#diagram .tl-shape")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Message Lily" }).fill("Draw again.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect.poll(() => questions.length).toBe(2);
  expect(questions[1].board).toEqual({ nodes: [], arrows: [] });
  const mode = page.getByRole("button", { name: "Explain on whiteboard" });
  await mode.click();
  await expect(mode).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#board")).toBeHidden();
});

test("automatic narration waits for the visible board reveal before advancing", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await selectClip(page);
  await page.evaluate(() => {
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        speak: (speech) => queueMicrotask(() => speech.onend()),
        cancel() {},
      },
    });
    window.reveals = [];
    let startedUnder;
    const currentCaption = () =>
      document.querySelector(".chat-message.lily:last-of-type p")?.textContent;
    const observer = new MutationObserver((records) => {
      for (const { target, oldValue } of records) {
        if (!target.matches(".board-lily")) continue;
        if (!target.hidden && startedUnder === undefined)
          startedUnder = currentCaption();
        if (target.hidden && oldValue === null && startedUnder !== undefined) {
          window.reveals.push({
            startedUnder,
            finishedUnder: currentCaption(),
          });
          startedUnder = undefined;
        }
      }
    });
    observer.observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden"],
      attributeOldValue: true,
    });
  });
  const first = {
    narration: "Start with the whole graph.",
    commands: plan.steps.flatMap((step) => step.commands),
  };
  const second = {
    narration: "Then inspect the starting node.",
    commands: [{ type: "highlight", id: "a" }],
  };
  await page.route("**/teach", (route) =>
    route.fulfill({ json: { plan: { ...plan, steps: [first, second] } } }),
  );
  await page.locator("#lily-launcher").click();
  await page.getByRole("button", { name: "Explain on whiteboard" }).click();
  await page
    .getByRole("textbox", { name: "Message Lily" })
    .fill("Draw the graph.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator("#quiz")).toBeVisible();
  const reveals = await page.evaluate(() => window.reveals);
  expect(reveals).toEqual([
    { startedUnder: first.narration, finishedUnder: first.narration },
    { startedUnder: second.narration, finishedUnder: second.narration },
  ]);
});

test("course plan opens a worksheet and Lily receives the annotated sheet", async ({
  page,
}) => {
  await page.goto("/#/courses");
  await page
    .getByRole("link", { name: /Algorithms and data structures/ })
    .click();
  await page.getByRole("link", { name: /Continue assignment/ }).click();
  const sheet = page.getByRole("img", { name: "Shortest paths problem sheet" });
  await expect(sheet).toBeVisible();
  const cleanFrame = await sheet.evaluate((img) => {
    const canvas = document.createElement("canvas");
    const ink = document.querySelector(".student-ink");
    canvas.width = ink.width;
    canvas.height = ink.height;
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.78).split(",")[1];
  });
  const { x, y } = await sheet.boundingBox();
  await page.mouse.move(x + 30, y + 30);
  await page.mouse.down();
  await page.mouse.move(x + 120, y + 50);
  await page.mouse.up();
  await page.route("**/teach", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      authorized: true,
      context: { id: "sample-paths", kind: "assignment" },
      frame: expect.stringMatching(/^\/9j\//),
    });
    expect(route.request().postDataJSON().frame).not.toBe(cleanFrame);
    return route.fulfill({ json: { plan } });
  });
  await page.locator("#lily-launcher").click();
  await page.locator("#question").fill("Which distances should I compare?");
  await expect(page.getByText(/^Sending shares/)).toHaveCount(0);
  await page.locator("#ask").click();
  await expect(page.locator(".chat-message.lily").first()).toContainText(
    plan.steps[0].narration,
  );
  await page.getByRole("button", { name: "Close chat" }).click();
  await page.getByRole("button", { name: "Clear your marks" }).click();
  expect(
    await page
      .locator(".student-ink")
      .evaluate((canvas) =>
        canvas
          .getContext("2d")
          .getImageData(0, 0, canvas.width, canvas.height)
          .data.some(Boolean),
      ),
  ).toBe(false);
});
