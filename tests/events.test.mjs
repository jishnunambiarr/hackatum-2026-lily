import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import {
  createEventsHandler,
  spansByLecture,
} from "../supabase/functions/events/handler.mjs";

const secret = "synthetic-learner-key-secret-0123456789abcdef";
const env = {
  SUPABASE_URL: "https://lily-test.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "eySynthetic.service.role",
  LILY_LEARNER_KEY_SECRET: secret,
};
const authorization = "Bearer eyFake.token.signature";
const userId = "00000000-0000-4000-8000-0000000000c1";
const lectureId = "11111111-1111-4111-8111-111111111111";
const hiddenLecture = "22222222-2222-4222-8222-222222222222";
const span = (at, to, id = lectureId, type = "watch_span") => ({
  v: 1,
  type,
  surface: { kind: "lecture", id },
  sessionId: "s1",
  at,
  to,
  occurredAt: "2026-11-29T10:00:00Z",
});

function post(body, { token = authorization, type = "application/json" } = {}) {
  return new Request(env.SUPABASE_URL + "/functions/v1/events", {
    method: "POST",
    headers: {
      "content-type": type,
      apikey: "sb_publishable_fake",
      authorization: token,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

// Fake Supabase: Auth knows one student who can open lectureId only.
function upstream({ insert = 201 } = {}) {
  const calls = { inserts: [], lectureReads: [] };
  const fetch = async (url, options) => {
    const href = String(url);
    if (href === env.SUPABASE_URL + "/auth/v1/user") {
      assert.equal(options.headers.authorization, authorization);
      return Response.json({ id: userId });
    }
    if (href.startsWith(env.SUPABASE_URL + "/rest/v1/lectures?")) {
      // Read with the caller's token, so row-level security applies.
      assert.equal(options.headers.authorization, authorization);
      calls.lectureReads.push(href);
      const id = new URL(href).searchParams.get("id").replace("eq.", "");
      return Response.json(id === lectureId ? [{ id }] : []);
    }
    if (href === env.SUPABASE_URL + "/rest/v1/lecture_watch_spans") {
      assert.equal(options.headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY);
      calls.inserts.push(JSON.parse(options.body));
      return new Response("", { status: insert });
    }
    assert.fail("Unexpected request to " + href);
  };
  return { fetch, calls };
}

test("watched spans are stored under the server's learner key", async () => {
  const { fetch, calls } = upstream();
  const handler = createEventsHandler(env, fetch);
  const res = await handler(
    post({
      v: 1,
      events: [
        span(0, 61.26),
        span(120, 120.5), // shorter than a second
        span(90, 80), // ends before it starts
        span(200, 260, lectureId, "play"), // not stored yet
        span(300, 360),
      ],
    }),
  );
  assert.equal(res.status, 202);
  assert.deepEqual(await res.json(), { stored: 2 });
  const learner_key = createHmac("sha256", secret)
    .update(userId + ":" + lectureId)
    .digest("hex");
  assert.deepEqual(calls.inserts, [
    [
      { lecture_id: lectureId, learner_key, start_sec: 0, end_sec: 61.3 },
      { lecture_id: lectureId, learner_key, start_sec: 300, end_sec: 360 },
    ],
  ]);
});

test("a lecture the caller cannot open is refused and nothing is stored", async () => {
  const { fetch, calls } = upstream();
  const handler = createEventsHandler(env, fetch);
  const res = await handler(
    post({ v: 1, events: [span(0, 60), span(0, 60, hiddenLecture)] }),
  );
  assert.equal(res.status, 404);
  assert.equal(calls.inserts.length, 0);
});

test("unsigned, malformed or oversized batches are refused", async () => {
  const { fetch, calls } = upstream();
  const handler = createEventsHandler(env, fetch);
  assert.equal(
    (await handler(post({ v: 1, events: [] }, { token: "" }))).status,
    401,
  );
  assert.equal(
    (await handler(post({ v: 1, events: [] }, { type: "text/plain" }))).status,
    415,
  );
  assert.equal((await handler(post("{not json"))).status, 400);
  assert.equal((await handler(post({ v: 2, events: [] }))).status, 400);
  assert.equal(
    (await handler(post({ v: 1, events: Array(201).fill(span(0, 60)) })))
      .status,
    400,
  );
  assert.equal(
    (
      await handler(
        post({ v: 1, events: [span(0, 60)], pad: "x".repeat(70000) }),
      )
    ).status,
    413,
  );
  assert.equal(calls.inserts.length, 0);
});

test("without the secret or service key nothing is recorded", async () => {
  for (const missing of [
    "LILY_LEARNER_KEY_SECRET",
    "SUPABASE_SERVICE_ROLE_KEY",
  ]) {
    const handler = createEventsHandler({ ...env, [missing]: "" }, () =>
      assert.fail("Contacted upstream"),
    );
    assert.equal(
      (await handler(post({ v: 1, events: [span(0, 60)] }))).status,
      503,
    );
  }
});

test("a failed write is reported to the collector so it can retry", async (t) => {
  t.mock.method(console, "error", () => {});
  const { fetch } = upstream({ insert: 500 });
  const handler = createEventsHandler(env, fetch);
  assert.equal(
    (await handler(post({ v: 1, events: [span(0, 60)] }))).status,
    502,
  );
});

test("preflight needs no session", async () => {
  const handler = createEventsHandler(env, () =>
    assert.fail("Contacted upstream"),
  );
  const res = await handler(
    new Request(env.SUPABASE_URL, { method: "OPTIONS" }),
  );
  assert.equal(res.status, 204);
  assert.match(
    res.headers.get("access-control-allow-headers"),
    /authorization/,
  );
});

test("spans are grouped by lecture and invalid events dropped", () => {
  const groups = spansByLecture({
    v: 1,
    events: [
      span(0, 60),
      span(0, 60, hiddenLecture.toUpperCase()),
      span(0, 60, "not-a-uuid"),
      { ...span(0, 60), surface: { kind: "exam", id: lectureId } },
      span(-5, 60),
      span(0, "60"),
    ],
  });
  assert.deepEqual([...groups.keys()], [lectureId, hiddenLecture]);
  assert.equal(spansByLecture({ v: 1 }), null);
});
