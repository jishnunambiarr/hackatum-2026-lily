import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createTeachHandler } from "../supabase/functions/teach/handler.mjs";

const env = {
  SUPABASE_URL: "https://lily-test.supabase.co",
  OPENAI_API_KEY: "synthetic-key",
};
const authorization = "Bearer eyFake.token.signature";
const plan = JSON.parse(
  readFileSync(new URL("./fixtures/teaching-plan-v1.json", import.meta.url)),
);
const input = {
  authorized: true,
  frame: "/9j/AAAA",
  question: "Why does A come first?",
  board: { nodes: [], arrows: [] },
  history: [],
};
function post(body, token = authorization) {
  return new Request(env.SUPABASE_URL + "/functions/v1/teach", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      apikey: "sb_publishable_fake",
      authorization: token,
    },
    body,
  });
}

test("preflight needs no session and permits the browser auth headers", async () => {
  const handler = createTeachHandler(env, () =>
    assert.fail("Preflight contacted upstream"),
  );
  const res = await handler(
    new Request(env.SUPABASE_URL, { method: "OPTIONS" }),
  );
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  assert.match(
    res.headers.get("access-control-allow-headers"),
    /authorization/,
  );
});

test("only a Supabase user can reach the model", async () => {
  let visits = 0;
  const handler = createTeachHandler(env, (url) => {
    assert.equal(String(url), env.SUPABASE_URL + "/auth/v1/user");
    return [
      new Response(null, { status: 401 }),
      Response.json({ id: "guest", is_anonymous: true }),
    ][visits++];
  });
  for (const token of [
    "",
    "Bearer sb_publishable_fake",
    authorization,
    authorization,
  ]) {
    assert.equal(
      (await handler(post(JSON.stringify(input), token))).status,
      401,
    );
  }
  assert.equal(visits, 2);
});

test("a verified session receives the shared validated plan after consenting", async () => {
  const calls = [];
  const handler = createTeachHandler(env, (url, options) => {
    calls.push(String(url));
    if (url instanceof URL) {
      assert.equal(options.headers.authorization, authorization);
      assert.equal(options.headers.apikey, "sb_publishable_fake");
      return Response.json({ id: "student" });
    }
    assert.equal(options.headers.authorization, "Bearer synthetic-key");
    const image = JSON.parse(options.body).messages[1].content[0].image_url.url;
    assert.equal(image, "data:image/jpeg;base64," + input.frame);
    return Response.json({
      choices: [{ message: { content: JSON.stringify(plan) } }],
    });
  });
  const result = await handler(post(JSON.stringify(input)));
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("cache-control"), "no-store");
  assert.deepEqual((await result.json()).plan, plan);
  assert.deepEqual(calls, [
    env.SUPABASE_URL + "/auth/v1/user",
    "https://api.openai.com/v1/chat/completions",
  ]);
});

test("with a valid session, malformed, oversized and declined requests never call the model", async () => {
  const handler = createTeachHandler(env, (url) => {
    assert.equal(String(url), env.SUPABASE_URL + "/auth/v1/user");
    return Response.json({ id: "student" });
  });
  for (const [body, status] of [
    ["{", 400],
    [JSON.stringify({ ...input, authorized: false }), 400],
    [" ".repeat(2_500_001), 413],
  ])
    assert.equal((await handler(post(body))).status, status);
});

test("an opted-in question is recorded by the function without question text", async () => {
  const lectureId = "11111111-1111-4111-8111-111111111111";
  const sessionId = "00000000-0000-4000-8000-000000000001";
  const inserts = [];
  const pending = [];
  const handler = createTeachHandler(
    { ...env, SUPABASE_SERVICE_ROLE_KEY: "eyJservice" },
    async (url, options) => {
      const path = new URL(url).pathname;
      if (path === "/auth/v1/user") return Response.json({ id: "user-1" });
      if (path === "/rest/v1/lecture_questions") {
        inserts.push({ options, body: JSON.parse(options.body) });
        return new Response(null, { status: 201 });
      }
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                ...plan,
                topic: "Order",
                question_tag: "Why A comes first",
              }),
            },
          },
        ],
      });
    },
    (work) => pending.push(work),
  );
  const res = await handler(
    post(
      JSON.stringify({
        ...input,
        insights: true,
        lectureId,
        sessionId,
        atSec: 7,
      }),
    ),
  );
  assert.equal(res.status, 200);
  assert.equal("topic" in (await res.json()), false);
  await Promise.all(pending);
  assert.equal(inserts[0].options.headers.authorization, "Bearer eyJservice");
  assert.deepEqual(inserts[0].body, {
    lecture_id: lectureId,
    session_id: sessionId,
    at_sec: 7,
    topic: "Order",
    question_tag: "Why A comes first",
    follow_up: false,
  });
});
