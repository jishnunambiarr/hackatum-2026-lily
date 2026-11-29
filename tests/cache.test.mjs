import assert from "node:assert/strict";
import test from "node:test";
import {
  answerFromPlan,
  cacheKey,
  cacheScope,
  isCacheable,
  lookupAnswer,
  questionKey,
  storeAnswer,
} from "../supabase/functions/_shared/cache.mjs";
import { serviceDb } from "../supabase/functions/_shared/db.mjs";

const lectureId = "11111111-1111-4111-8111-111111111111";
const ask = {
  question: "Why does this RELAX?!  ",
  history: [],
  context: { kind: "lecture", id: lectureId, atSec: 1603 },
};
const env = {
  SUPABASE_URL: "https://lily-test.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_synthetic",
};

// A fake PostgREST that keeps cached rows and answers find_answer.
function fakeDatabase({ fail = false } = {}) {
  const rows = [];
  const requests = [];
  const fetch = async (url, options) => {
    requests.push({ url: String(url), options });
    if (fail) return new Response("{}", { status: 503 });
    const path = new URL(url).pathname;
    const body = JSON.parse(options.body);
    if (path === "/rest/v1/answer_cache") {
      const duplicate = rows.some(
        (r) =>
          r.lecture_id === body.lecture_id &&
          r.scope === body.scope &&
          r.content_version === body.content_version &&
          r.question_key === body.question_key,
      );
      if (!duplicate) rows.push({ ...body, hits: 0 });
      return new Response("", { status: 201 });
    }
    if (path === "/rest/v1/rpc/find_answer") {
      const row = rows.find(
        (r) =>
          r.lecture_id === body.l &&
          r.scope === body.s &&
          r.content_version === body.v &&
          r.question_key === body.q,
      );
      if (row) row.hits++;
      return Response.json(row ? [row] : []);
    }
    assert.fail("Unexpected request to " + path);
  };
  return { db: serviceDb(env, fetch), rows, requests };
}

test("question keys ignore case, punctuation and spacing", () => {
  assert.equal(questionKey(ask.question), "why does this relax");
  assert.equal(
    questionKey("Wieso   wird d[v] kleiner?"),
    "wieso wird d v kleiner",
  );
  assert.equal(questionKey("x".repeat(400)).length, 300);
  assert.equal(questionKey("?!"), "");
});

test("the scope is the segment when known, else the 30-second window", () => {
  assert.equal(cacheScope({ atSec: 1603, segment: 7 }), "seg:7");
  assert.equal(cacheScope({ atSec: 1603 }), "win:1590");
  assert.equal(cacheScope({ atSec: 29.9 }), "win:0");
  assert.equal(cacheScope({ atSec: -1 }), null);
});

test("only a first explanation about a lecture moment uses the cache", () => {
  assert.equal(isCacheable(ask), true);
  assert.equal(isCacheable({ ...ask, mode: "explain" }), true);
  for (const change of [
    { context: undefined },
    { context: { kind: "assignment", id: "a1" } },
    { mode: "quiz" },
    { history: ["Earlier answer"] },
    { selection: { x: 0, y: 0, w: 0.5, h: 0.5 } },
    { whiteboard: true },
    { fresh: true },
  ])
    assert.equal(
      isCacheable({ ...ask, ...change }),
      false,
      JSON.stringify(change),
    );
  assert.deepEqual(cacheKey(ask, { lectureId, atSec: 1603 }), {
    lectureId,
    scope: "win:1590",
    contentVersion: 1,
    question: "why does this relax",
  });
  assert.equal(
    cacheKey({ ...ask, fresh: true }, { lectureId, atSec: 1603 }),
    null,
  );
  assert.equal(
    cacheKey({ ...ask, question: "??" }, { lectureId, atSec: 1603 }),
    null,
  );
});

test("a stored answer is found again and its hit counted", async () => {
  const { db, rows, requests } = fakeDatabase();
  const key = cacheKey(ask, { lectureId, atSec: 1603 });
  assert.equal(await lookupAnswer(db, key), null);
  const citations = [{ tag: "T1", atSec: 1603, label: "26:43" }];
  assert.equal(
    await storeAnswer(db, key, {
      answer: answerFromPlan({
        steps: [
          { narration: "Relaxing checks a shorter path. " },
          { narration: "So d[v] can drop." },
        ],
      }),
      citations,
      questionTag: "Why relaxation can lower a distance",
    }),
    true,
  );
  assert.deepEqual(await lookupAnswer(db, key), {
    cached: true,
    mode: "explain",
    answer: "Relaxing checks a shorter path.\n\nSo d[v] can drop.",
    citations,
    questionTag: "Why relaxation can lower a distance",
  });
  assert.equal(rows[0].hits, 1);
  // A second student storing the same question keeps the first answer.
  await storeAnswer(db, key, { answer: "Another answer" });
  assert.equal(rows.length, 1);
  const store = requests.find((r) => r.url.includes("/answer_cache"));
  assert.match(
    store.url,
    /on_conflict=lecture_id%2Cscope%2Ccontent_version%2Cquestion_key/,
  );
  assert.match(store.options.headers.prefer, /resolution=ignore-duplicates/);
  // A new-style secret key is not a JWT, so it goes only in the apikey header.
  assert.equal(store.options.headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY);
  assert.equal(store.options.headers.authorization, undefined);
});

test("answers that are empty or too long are not stored", async () => {
  const { db, rows } = fakeDatabase();
  const key = cacheKey(ask, { lectureId, atSec: 1603 });
  assert.equal(await storeAnswer(db, key, { answer: " " }), false);
  assert.equal(await storeAnswer(db, key, { answer: "x".repeat(4001) }), false);
  assert.equal(await storeAnswer(db, null, { answer: "Fine" }), false);
  assert.equal(rows.length, 0);
});

test("a database failure is a miss and a skipped store, never an error", async (t) => {
  t.mock.method(console, "error", () => {});
  const { db } = fakeDatabase({ fail: true });
  const key = cacheKey(ask, { lectureId, atSec: 1603 });
  assert.equal(await lookupAnswer(db, key), null);
  assert.equal(await storeAnswer(db, key, { answer: "Fine" }), false);
  assert.equal(await lookupAnswer(null, key), null);
});
