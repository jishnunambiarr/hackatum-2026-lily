// The teach handler with the answer cache and question recording (#31, 4.1).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createTeachHandler } from "../supabase/functions/teach/handler.mjs";
import { summarize } from "../worker/web/insights-summary.mjs";

const env = {
  SUPABASE_URL: "https://lily-test.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "eySynthetic.service.role",
  OPENAI_API_KEY: "synthetic-key",
  LILY_LEARNER_KEY_SECRET: "synthetic-learner-key-secret-0123456789abcdef",
};
const plan = JSON.parse(
  readFileSync(new URL("./fixtures/teaching-plan-v1.json", import.meta.url)),
);
const lectureId = "11111111-1111-4111-8111-111111111111";
const draftId = "22222222-2222-4222-8222-222222222222";
const students = ["c1", "c2", "c3", "c4"].map((n, i) => ({
  token: `Bearer eyStudent${i}.token.signature`,
  id: `00000000-0000-4000-8000-0000000000${n}`,
}));
const ask = (question, extra = {}) => ({
  authorized: true,
  frame: "/9j/AAAA",
  question,
  board: { nodes: [], arrows: [] },
  history: [],
  context: { kind: "lecture", id: lectureId, atSec: 1603 },
  acceptCached: true,
  ...extra,
});

// A fake Supabase (Auth, row-level security on lectures, the insights tables
// and find_answer) and a fake OpenAI for teaching and for question labels.
function world({ teachStatus = 200, recordStatus = 201 } = {}) {
  const state = { questions: [], cache: [], teachCalls: 0, labelCalls: 0 };
  const background = [];
  const fetch = async (url, options = {}) => {
    const href = String(url);
    const body = options.body ? JSON.parse(options.body) : null;
    if (href === env.SUPABASE_URL + "/auth/v1/user") {
      const student = students.find(
        (s) => s.token === options.headers.authorization,
      );
      return student
        ? Response.json({ id: student.id })
        : new Response(null, { status: 401 });
    }
    if (href.startsWith(env.SUPABASE_URL + "/rest/v1/lectures?")) {
      // Students see the published lecture, not the draft.
      const id = new URL(href).searchParams.get("id").replace("eq.", "");
      return Response.json(id === lectureId ? [{ id, title: "Paths" }] : []);
    }
    if (href.startsWith(env.SUPABASE_URL + "/rest/v1/")) {
      assert.equal(options.headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY);
      const path = new URL(href).pathname;
      if (path === "/rest/v1/lecture_questions") {
        if (recordStatus !== 201)
          return new Response("{}", { status: recordStatus });
        state.questions.push({ ...body, created_at: new Date().toISOString() });
        return new Response("", { status: 201 });
      }
      if (path === "/rest/v1/answer_cache") {
        const same = (r) =>
          r.scope === body.scope && r.question_key === body.question_key;
        if (!state.cache.some(same)) state.cache.push({ ...body, hits: 0 });
        return new Response("", { status: 201 });
      }
      if (path === "/rest/v1/rpc/find_answer") {
        // The real function matches by trigram similarity; exact keys suffice here.
        const row = state.cache.find(
          (r) =>
            r.lecture_id === body.l &&
            r.scope === body.s &&
            r.content_version === body.v &&
            r.question_key === body.q,
        );
        if (row) row.hits++;
        return Response.json(row ? [row] : []);
      }
    }
    if (href === "https://api.openai.com/v1/chat/completions") {
      if (body.response_format?.json_schema?.name === "question_labels") {
        state.labelCalls++;
        return Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  topic: "Edge relaxation",
                  question_tag: "Why relaxation can lower a distance",
                  category: "why",
                }),
              },
            },
          ],
        });
      }
      state.teachCalls++;
      if (teachStatus !== 200)
        return new Response("{}", { status: teachStatus });
      return Response.json({
        choices: [{ message: { content: JSON.stringify(plan) } }],
      });
    }
    assert.fail("Unexpected request to " + href);
  };
  const waitUntil = (promise) => background.push(promise);
  const settle = () => Promise.all(background.splice(0));
  return { fetch, state, waitUntil, settle };
}

function post(input, student = students[0]) {
  return new Request(env.SUPABASE_URL + "/functions/v1/teach", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      apikey: "sb_publishable_fake",
      authorization: student.token,
    },
    body: JSON.stringify(input),
  });
}

test("the second student gets the cached answer, everyone is recorded, and the dashboard shows the moment", async () => {
  const { fetch, state, waitUntil, settle } = world();
  const handler = createTeachHandler(env, fetch, { waitUntil });

  const first = await handler(post(ask("Why does this relax?"), students[0]));
  assert.equal(first.status, 200);
  assert.deepEqual((await first.json()).plan, plan);
  await settle();
  assert.equal(state.teachCalls, 1);
  assert.deepEqual(
    state.cache.map((r) => [r.scope, r.question_key]),
    [["win:1590", "why does this relax"]],
  );
  assert.equal(state.cache[0].answer, "Start at A.\n\nCompare B.");

  // Punctuation and case do not matter, and 1610 s is in the same window.
  const second = await handler(
    post(
      ask("why does this relax", {
        context: { kind: "lecture", id: lectureId, atSec: 1610 },
      }),
      students[1],
    ),
  );
  assert.equal(second.status, 200);
  assert.equal(second.headers.get("access-control-allow-origin"), "*");
  assert.deepEqual(await second.json(), {
    cached: true,
    mode: "explain",
    answer: "Start at A.\n\nCompare B.",
    citations: [],
  });
  await settle();
  assert.equal(state.teachCalls, 1, "no teaching model call on a hit");

  await handler(post(ask("Why does this relax"), students[2]));
  await settle();
  assert.equal(state.teachCalls, 1);
  assert.equal(state.cache[0].hits, 2);

  // Every question was recorded, under three different learner keys.
  assert.equal(state.questions.length, 3);
  assert.equal(new Set(state.questions.map((q) => q.learner_key)).size, 3);
  for (const q of state.questions) {
    assert.equal(q.lecture_id, lectureId);
    assert.equal(q.category, "why");
    assert.ok(!JSON.stringify(q).includes("relax?"));
  }
  // With three learners the dashboard shows the moment (its category view is #34).
  const summary = summarize(state.questions, 3);
  assert.equal(summary.withheld, false);
  const moment = summary.timeline.buckets.find((b) => b.learners);
  assert.equal(moment.learners, 3);
  assert.equal(
    moment.startSec <= 1603 &&
      1610 < moment.startSec + summary.timeline.bucketSec,
    true,
  );
});

test("a client that cannot show text answers is always taught, but still fills the cache", async () => {
  const { fetch, state, waitUntil, settle } = world();
  const handler = createTeachHandler(env, fetch, { waitUntil });
  for (const student of students.slice(0, 2)) {
    const res = await handler(
      post(ask("Why does this relax?", { acceptCached: undefined }), student),
    );
    assert.deepEqual((await res.json()).plan, plan);
  }
  await settle();
  assert.equal(state.teachCalls, 2);
  assert.equal(state.cache.length, 1);
  assert.equal(state.cache[0].hits, 0);
  assert.equal(state.questions.length, 2);
});

test("follow-ups, selections, whiteboards and Explain again skip the cache but are recorded", async () => {
  const { fetch, state, waitUntil, settle } = world();
  const handler = createTeachHandler(env, fetch, { waitUntil });
  await handler(post(ask("Why does this relax?")));
  await settle();
  for (const extra of [
    { history: ["Lily: Start at A."] },
    { selection: { x: 0.1, y: 0.1, w: 0.3, h: 0.3 } },
    { whiteboard: true },
    { fresh: true },
  ]) {
    const res = await handler(post(ask("Why does this relax?", extra)));
    assert.ok((await res.json()).plan, JSON.stringify(extra));
  }
  await settle();
  assert.equal(state.teachCalls, 5);
  assert.equal(state.cache[0].hits, 0);
  assert.equal(state.questions.length, 5);
  assert.deepEqual(
    state.questions.map((q) => q.follow_up),
    [false, true, false, false, false],
  );
});

test("without a lecture the caller can open, or without consent, nothing is looked up or recorded", async () => {
  const { fetch, state, waitUntil, settle } = world();
  const handler = createTeachHandler(env, fetch, { waitUntil });
  const cases = [
    ask("Why?", { context: undefined }),
    ask("Why?", { context: { kind: "lecture", id: draftId, atSec: 10 } }),
    ask("Why?", { context: { kind: "lecture", id: "demo-graphs", atSec: 10 } }),
    ask("Why?", { context: { kind: "lecture", id: lectureId } }),
  ];
  for (const input of cases)
    assert.equal((await handler(post(input))).status, 200);
  // Without consent the request is refused before anything happens.
  assert.equal(
    (await handler(post(ask("Why?", { authorized: false })))).status,
    400,
  );
  await settle();
  assert.equal(state.teachCalls, 4);
  assert.equal(state.labelCalls, 0);
  assert.equal(state.questions.length, 0);
  assert.equal(state.cache.length, 0);
});

test("a failed answer is not recorded or cached, and a failed recording never changes the answer", async (t) => {
  t.mock.method(console, "error", () => {});
  const failing = world({ teachStatus: 500 });
  let handler = createTeachHandler(env, failing.fetch, {
    waitUntil: failing.waitUntil,
  });
  assert.equal((await handler(post(ask("Why does this relax?")))).status, 502);
  await failing.settle();
  assert.equal(failing.state.questions.length, 0);
  assert.equal(failing.state.cache.length, 0);

  const refusing = world({ recordStatus: 500 });
  handler = createTeachHandler(env, refusing.fetch, {
    waitUntil: refusing.waitUntil,
  });
  const res = await handler(post(ask("Why does this relax?")));
  assert.deepEqual((await res.json()).plan, plan);
  await refusing.settle();
});

test("with the lecture context builder, the cache scope is the segment", async () => {
  const { fetch, state, waitUntil, settle } = world();
  const contexts = [];
  const handler = createTeachHandler(env, fetch, {
    waitUntil,
    buildContext: async (input, options) => {
      contexts.push(options.headers.authorization);
      return { segmentSeq: 7, text: "Slide on screen (12)" };
    },
  });
  await handler(post(ask("Why does this relax?")));
  await settle();
  assert.deepEqual(contexts, [students[0].token]);
  assert.equal(state.cache[0].scope, "seg:7");
  // Another moment in the same segment shares the answer.
  const res = await handler(
    post(
      ask("Why does this relax?", {
        context: { kind: "lecture", id: lectureId, atSec: 1700 },
      }),
      students[1],
    ),
  );
  assert.equal((await res.json()).cached, true);
});
