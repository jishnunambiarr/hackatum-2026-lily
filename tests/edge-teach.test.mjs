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

test("only validated narration from the signed-in learner reaches ElevenLabs", async () => {
  let learner = "student";
  const calls = [];
  const handler = createTeachHandler(
    { ...env, ELEVENLABS_API_KEY: "synthetic-elevenlabs" },
    (url, options) => {
      if (url instanceof URL) return Response.json({ id: learner });
      if (url.includes("api.openai.com"))
        return Response.json({
          choices: [{ message: { content: JSON.stringify(plan) } }],
        });
      calls.push({
        url,
        headers: options.headers,
        body: JSON.parse(options.body),
      });
      return new Response(new Uint8Array([0x49, 0x44, 0x33]), {
        headers: { "content-type": "audio/mpeg" },
      });
    },
  );
  const submit = (payload, auth = authorization) =>
    handler(post(JSON.stringify(payload), auth));
  const oldClient = await submit(input);
  assert.equal((await oldClient.json()).voiceGrants, undefined);
  const prepared = await submit({ ...input, voice: "elevenlabs" });
  const result = await prepared.json();
  assert.deepEqual(result.plan, plan);
  assert.equal(result.voiceGrants.length, plan.steps.length);
  assert.equal(calls.length, 0);
  const request = {
    type: "narrate",
    text: plan.steps[0].narration,
    voiceGrant: result.voiceGrants[0],
  };
  assert.equal((await submit(request, "")).status, 401);
  assert.equal(
    (await submit({ ...request, text: "Different text" })).status,
    403,
  );
  assert.equal(
    (await submit({ ...request, voiceGrant: result.voiceGrants[1] })).status,
    403,
  );
  assert.equal(
    (
      await submit({
        ...request,
        voiceGrant: "1000000000000." + request.voiceGrant.split(".")[1],
      })
    ).status,
    400,
  );
  learner = "another-student";
  assert.equal((await submit(request)).status, 403);
  assert.equal(calls.length, 0);

  learner = "student";
  const audio = await submit(request);
  assert.equal(audio.status, 200);
  assert.equal(audio.headers.get("cache-control"), "no-store");
  assert.equal(audio.headers.get("access-control-allow-origin"), "*");
  assert.equal(audio.headers.get("content-type"), "audio/mpeg");
  assert.deepEqual(
    new Uint8Array(await audio.arrayBuffer()),
    new Uint8Array([0x49, 0x44, 0x33]),
  );
  assert.equal(calls.length, 1);
  assert.equal(
    new URL(calls[0].url).pathname,
    "/v1/text-to-speech/OZ0L6eISlOejga3XjDFt",
  );
  assert.equal(calls[0].headers["xi-api-key"], "synthetic-elevenlabs");
  assert.deepEqual(calls[0].body, {
    text: request.text,
    model_id: "eleven_flash_v2_5",
  });
});

test("a rejected ElevenLabs request returns a recoverable error and honors the configured voice", async () => {
  const handler = createTeachHandler(
    {
      ...env,
      ELEVENLABS_API_KEY: "synthetic-elevenlabs",
      ELEVENLABS_VOICE_ID: "voice-for-test",
    },
    (url) => {
      if (url instanceof URL) return Response.json({ id: "student" });
      if (url.includes("api.openai.com"))
        return Response.json({
          choices: [{ message: { content: JSON.stringify(plan) } }],
        });
      assert.equal(new URL(url).pathname, "/v1/text-to-speech/voice-for-test");
      return new Response("provider error detail", { status: 429 });
    },
  );
  const planResult = await handler(
    post(JSON.stringify({ ...input, voice: "elevenlabs" })),
  );
  const { voiceGrants } = await planResult.json();
  const res = await handler(
    post(
      JSON.stringify({
        type: "narrate",
        text: plan.steps[0].narration,
        voiceGrant: voiceGrants[0],
      }),
    ),
  );
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { error: "Lily’s voice is unavailable." });
});

test("stored exam mode overrides the client and usage records contain only classified help", async () => {
  const a = "00000000-0000-4000-8000-000000000099";
  let policy, usage;
  const handler = createTeachHandler(
    { ...env, SUPABASE_SERVICE_ROLE_KEY: "service-test" },
    (url, options) => {
      const path = new URL(url).pathname;
      if (path === "/auth/v1/user") return Response.json({ id: "student" });
      if (path === "/rest/v1/assignments")
        return Response.json([{ kind: "exam" }]);
      if (path.endsWith("record_usage")) {
        usage = JSON.parse(options.body);
        return new Response(null, { status: 204 });
      }
      policy = JSON.parse(options.body).messages[0].content;
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                ...plan,
                usage: { category: "why", helpLevel: "guiding_question" },
              }),
            },
          },
        ],
      });
    },
  );
  const res = await handler(
    post(JSON.stringify({ ...input, context: { id: a, kind: "lecture" } })),
  );
  assert.equal(res.status, 200);
  assert.match(policy, /attempt before giving hints/);
  assert.deepEqual(usage, {
    s: "student",
    a,
    m: "exam",
    h: "guiding_question",
    c: "why",
    t: null,
  });
  assert.deepEqual((await res.json()).plan, plan);
});

test("an unavailable assignment never falls back to general tutoring", async () => {
  const handler = createTeachHandler(env, (url) => {
    const path = new URL(url).pathname;
    if (path === "/auth/v1/user") return Response.json({ id: "student" });
    if (path === "/rest/v1/assignments") return Response.json([]);
    assert.fail("The missing assignment reached the model");
  });
  const res = await handler(
    post(
      JSON.stringify({
        ...input,
        context: { id: "00000000-0000-4000-8000-000000000099", kind: "exam" },
      }),
    ),
  );
  assert.equal(res.status, 422);
});
