import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { teach, validatePlan } from "../supabase/functions/_shared/teach.mjs";

const board = { nodes: [], arrows: [] };
const input = {
  authorized: true,
  question: "Why is C first?",
  frame: "/9j/AAAA",
  board,
  history: [],
};
const plan = JSON.parse(
  readFileSync(
    new URL("./fixtures/teaching-plan-v1.json", import.meta.url),
    "utf8",
  ),
);
test("model request carries the confirmed frame and returns the validated board plan", async () => {
  const result = await teach(
    input,
    { OPENAI_API_KEY: "test", LILY_MODEL_ID: "test-model" },
    async (url, options) => {
      assert.equal(url, "https://api.openai.com/v1/chat/completions");
      const request = JSON.parse(options.body);
      assert.equal(request.model, "test-model");
      assert.equal(
        request.messages[1].content[0].image_url.url,
        `data:image/jpeg;base64,${input.frame}`,
      );
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                ...plan,
                topic: " Cheapest  path ",
                question_tag: " Why  B   is cheaper ",
              }),
            },
          },
        ],
      });
    },
  );
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), {
    model: "test-model",
    plan,
    topic: "Cheapest path",
    questionTag: "Why B is cheaper",
  });
});
test("a missing topic falls back to the first concept and never rejects the lesson", async () => {
  const result = await teach(input, { OPENAI_API_KEY: "test" }, async () =>
    Response.json({
      choices: [{ message: { content: JSON.stringify(plan) } }],
    }),
  );
  assert.equal((await result.json()).topic, "A");
});
test("a configured provider receives zero calls when consent is missing or the frame is invalid", async () => {
  let calls = 0;
  async function provider() {
    calls++;
    throw new Error("Unexpected provider call");
  }
  for (const payload of [
    { ...input, authorized: false },
    { ...input, authorized: undefined },
    { ...input, frame: "" },
  ]) {
    assert.equal(
      (await teach(payload, { OPENAI_API_KEY: "test" }, provider)).status,
      400,
    );
  }
  assert.equal(calls, 0);
});
test("missing provider configuration gives a recoverable setup error", async () => {
  assert.equal((await teach(input, {})).status, 503);
});
test("a late invalid arrow rejects the entire multi-step plan", () => {
  const broken = structuredClone(plan);
  broken.steps
    .at(-1)
    .commands.push({ type: "arrow", from: "a", to: "missing", text: "" });
  const initial = { nodes: [], arrows: [] };
  assert.throws(() => validatePlan(broken, initial));
  assert.deepEqual(initial, { nodes: [], arrows: [] });
});
test("follow-up edits retain the committed scene and unknown references are rejected atomically", () => {
  const existing = {
    nodes: [{ id: "c", text: "C", highlighted: false }],
    arrows: [],
  };
  const followUp = {
    ...plan,
    steps: [
      {
        narration: "Revise C.",
        commands: [
          { type: "highlight", id: "c" },
          { type: "updateText", id: "c", text: "C · 1" },
        ],
      },
    ],
  };
  validatePlan(followUp, existing);
  for (const invalid of [
    { type: "unknown" },
    { type: "highlight", id: "missing" },
    { type: "node", id: "c", text: "again" },
  ]) {
    const bad = structuredClone(followUp);
    bad.steps[0].commands.push(invalid);
    assert.throws(() => validatePlan(bad, existing));
    assert.equal(existing.nodes[0].text, "C");
  }
});
test("malformed model output, bad quiz answers and service failures produce recoverable errors", async () => {
  const invalid = structuredClone(plan);
  invalid.check.answer = 3;
  for (const response of [
    Response.json({ choices: [] }),
    Response.json({
      choices: [{ message: { content: JSON.stringify(invalid) } }],
    }),
    new Response("", { status: 429 }),
  ]) {
    assert.equal(
      (await teach(input, { OPENAI_API_KEY: "test" }, async () => response))
        .status,
      502,
    );
  }
});

test("an inline-only plan accepts normalized marks and rejects off-frame or invisible strokes", () => {
  const mark = { kind: "circle", x1: 0.1, y1: 0.3, x2: 0.5, y2: 0.6 };
  const visual = (candidate) => ({
    ...plan,
    steps: [{ narration: "Look here.", commands: [], mark: candidate }],
  });
  for (const kind of ["circle", "pointer", "underline"])
    validatePlan(visual({ ...mark, kind }), board);
  for (const invalid of [
    { kind: "script" },
    { y2: 1.2 },
    { x1: NaN },
    { x2: mark.x1 },
  ]) {
    assert.throws(() => validatePlan(visual({ ...mark, ...invalid }), board));
  }
});
