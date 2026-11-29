import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { recordQuestion } from "../supabase/functions/_shared/record.mjs";

const secret = "synthetic-learner-key-secret-0123456789abcdef";
const env = {
  SUPABASE_URL: "https://lily-test.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "eySynthetic.service.role",
  OPENAI_API_KEY: "synthetic-key",
  LILY_LEARNER_KEY_SECRET: secret,
};
const userId = "00000000-0000-4000-8000-0000000000c1";
const lectureId = "11111111-1111-4111-8111-111111111111";
const question = "Why does relaxing this edge make the distance smaller, Dana?";

// A fake provider: the labelling model and PostgREST.
function provider({ labels, model = 200, insert = 201 } = {}) {
  const calls = { model: [], inserts: [] };
  const fetch = async (url, options) => {
    const href = String(url);
    if (href.startsWith("https://api.openai.com/")) {
      calls.model.push(JSON.parse(options.body));
      if (model !== 200) return new Response("{}", { status: model });
      return Response.json({
        choices: [{ message: { content: JSON.stringify(labels) } }],
      });
    }
    if (href === env.SUPABASE_URL + "/rest/v1/lecture_questions") {
      calls.inserts.push({
        body: JSON.parse(options.body),
        headers: options.headers,
      });
      return new Response(
        insert === 201 ? "" : JSON.stringify({ code: "23514" }),
        {
          status: insert,
        },
      );
    }
    assert.fail("Unexpected request to " + href);
  };
  return { fetch, calls };
}
const labels = {
  topic: "Dijkstra relaxation",
  question_tag: "Why relaxation can lower a distance",
  category: "why",
};
const quiet = (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.method(console, "warn", () => {});
};

test("a question is recorded with its labels and learner key, never its wording", async () => {
  const { fetch, calls } = provider({ labels });
  const result = await recordQuestion(
    env,
    { userId, lectureId, atSec: 1603.24, question, followUp: false },
    fetch,
  );
  assert.deepEqual(result, { recorded: true });
  assert.equal(calls.model.length, 1);
  assert.equal(calls.model[0].messages[1].content, question);
  assert.equal(calls.model[0].response_format.type, "json_schema");
  const [insert] = calls.inserts;
  assert.deepEqual(insert.body, {
    lecture_id: lectureId,
    learner_key: createHmac("sha256", secret)
      .update(userId + ":" + lectureId)
      .digest("hex"),
    at_sec: 1603.2,
    topic: "Dijkstra relaxation",
    question_tag: "Why relaxation can lower a distance",
    category: "why",
    follow_up: false,
  });
  assert.equal(insert.headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY);
  assert.equal(
    insert.headers.authorization,
    "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY,
  );
  const stored = JSON.stringify(insert.body);
  assert.ok(!stored.includes("Dana") && !stored.includes(userId));
});

test("follow-ups are marked and the model can be chosen", async () => {
  const { fetch, calls } = provider({ labels });
  await recordQuestion(
    { ...env, LILY_INSIGHTS_MODEL_ID: "synthetic-small" },
    { userId, lectureId, atSec: 10, question, followUp: true },
    fetch,
  );
  assert.equal(calls.model[0].model, "synthetic-small");
  assert.equal(calls.inserts[0].body.follow_up, true);
});

test("labels that are too long, unknown or repeat the student are dropped", async () => {
  const { fetch, calls } = provider({
    labels: {
      topic: "x".repeat(61),
      question_tag:
        "why does relaxing this edge make the distance smaller dana",
      category: "gossip",
    },
  });
  const result = await recordQuestion(
    env,
    { userId, lectureId, atSec: 10, question },
    fetch,
  );
  assert.deepEqual(result, { recorded: true });
  assert.deepEqual(
    [
      calls.inserts[0].body.topic,
      calls.inserts[0].body.question_tag,
      calls.inserts[0].body.category,
    ],
    [null, null, null],
  );
});

test("a failed labelling call still records the moment", async (t) => {
  quiet(t);
  const { fetch, calls } = provider({ model: 429 });
  const result = await recordQuestion(
    env,
    { userId, lectureId, atSec: 10, question },
    fetch,
  );
  assert.deepEqual(result, { recorded: true });
  assert.equal(calls.inserts[0].body.topic, null);
  // The question never reaches the logs.
  for (const call of console.error.mock.calls)
    assert.ok(!JSON.stringify(call.arguments).includes("Dana"));
});

test("nothing is recorded without a secret, service key or valid input, and it never throws", async (t) => {
  quiet(t);
  const { fetch, calls } = provider({ labels });
  const ask = (overrides, input = {}) =>
    recordQuestion(
      { ...env, ...overrides },
      { userId, lectureId, atSec: 10, question, ...input },
      fetch,
    );
  assert.equal(
    (await ask({ LILY_LEARNER_KEY_SECRET: "" })).reason,
    "no learner key secret",
  );
  assert.equal(
    (await ask({ SUPABASE_SERVICE_ROLE_KEY: "" })).reason,
    "no service credentials",
  );
  assert.equal((await ask({}, { atSec: -1 })).reason, "invalid moment");
  assert.equal((await ask({}, { question: " " })).reason, "invalid question");
  assert.equal((await ask({}, { userId: "not-a-uuid" })).recorded, false);
  assert.equal(calls.inserts.length, 0);
});

test("a database refusal is reported, not thrown", async (t) => {
  quiet(t);
  const { fetch } = provider({ labels, insert: 400 });
  assert.deepEqual(
    await recordQuestion(
      env,
      { userId, lectureId, atSec: 10, question },
      fetch,
    ),
    { recorded: false, reason: "insert failed" },
  );
});
