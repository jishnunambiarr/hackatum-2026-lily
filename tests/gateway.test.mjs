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
      assert.deepEqual(request.response_format, { type: "json_object" });
      assert.equal(
        request.messages[1].content[0].image_url.url,
        `data:image/jpeg;base64,${input.frame}`,
      );
      return Response.json({
        choices: [{ message: { content: JSON.stringify(plan) } }],
      });
    },
  );
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { model: "test-model", plan });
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

test("an oversized whiteboard response gets one bounded repair and keeps the browser plan format", async () => {
  const oversized = structuredClone(plan);
  while (oversized.steps[0].commands.length < 9) {
    oversized.steps[0].commands.push({ type: "highlight", id: "a" });
  }
  const corrected = structuredClone(plan);
  for (const step of corrected.steps) step.mark = null;
  const attempts = [];
  const reply = (value) =>
    Response.json({
      choices: [{ message: { content: JSON.stringify(value) } }],
    });
  const result = await teach(
    input,
    { OPENAI_API_KEY: "test" },
    async (_, request) => {
      const body = JSON.parse(request.body);
      attempts.push(body);
      return reply(attempts.length === 1 ? oversized : corrected);
    },
  );
  assert.equal(result.status, 200);
  assert.deepEqual((await result.json()).plan, plan);
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].response_format.type, "json_schema");
  assert.equal(attempts[0].response_format.json_schema.strict, true);
  assert.equal(
    attempts[0].response_format.json_schema.schema.properties.steps.items
      .properties.commands.maxItems,
    8,
  );
  assert.match(
    attempts[1].messages.at(-1).content,
    /at most eight drawing commands/,
  );
  assert.deepEqual(attempts[1].messages.slice(0, -1), attempts[0].messages);
});

test("provider errors and refusals are not retried", async () => {
  for (const [response, status] of [
    [new Response("", { status: 429 }), 502],
    [
      Response.json({ choices: [{ message: { refusal: "Cannot answer." } }] }),
      422,
    ],
  ]) {
    let calls = 0;
    const result = await teach(input, { OPENAI_API_KEY: "test" }, async () => {
      calls++;
      return response;
    });
    assert.equal(result.status, status);
    assert.equal(calls, 1);
  }
});

test("an invalid plan after the repair returns a drawing error", async () => {
  let calls = 0;
  const result = await teach(input, { OPENAI_API_KEY: "test" }, async () => {
    calls++;
    return Response.json({ choices: [{ message: { content: "{}" } }] });
  });
  assert.equal(result.status, 502);
  assert.equal(calls, 2);
  assert.match((await result.json()).error, /couldn't build a valid drawing/);
});

test("surrounding whitespace on the OpenAI key is removed while an invalid header value is rejected", async () => {
  const corrected = await teach(
    input,
    { OPENAI_API_KEY: "  test\n" },
    async (_, request) => {
      assert.equal(request.headers.authorization, "Bearer test");
      return Response.json({
        choices: [{ message: { content: JSON.stringify(plan) } }],
      });
    },
  );
  assert.equal(corrected.status, 200);
  const invalid = await teach(input, { OPENAI_API_KEY: "test\nkey" }, () =>
    assert.fail("Invalid key reached the provider"),
  );
  assert.equal(invalid.status, 503);
  assert.equal((await invalid.json()).code, "provider_key_format");
});

test("transport failures reveal a safe category without leaking upstream details", async () => {
  const result = await teach(input, { OPENAI_API_KEY: "test" }, () => {
    throw new TypeError("TLS failure: secret debug context");
  });
  assert.equal(result.status, 502);
  const body = await result.json();
  assert.equal(body.code, "provider_tls");
  assert.doesNotMatch(body.error, /secret debug context/);
});
