import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import test from "node:test";
import { createStudio } from "../worker/server.mjs";

async function studio(t, options = {}) {
  const library = await mkdtemp(join(tmpdir(), "lily-http-"));
  const server = createStudio({ library, env: {}, ...options });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(library, { recursive: true, force: true });
  });
  const url = "http://127.0.0.1:" + server.address().port;
  const headers = { origin: url, "x-lily-client": "lecture-web" };
  return { url, headers };
}

const plan = JSON.parse(
  await readFile(new URL("./fixtures/teaching-plan-v1.json", import.meta.url)),
);
async function upload(url, headers) {
  const response = await fetch(url + "/lectures", {
    method: "POST",
    headers: {
      ...headers,
      "content-type": "video/webm",
      "x-lecture-name": "lesson.webm",
    },
    body: await readFile(new URL("./fixtures/lecture.webm", import.meta.url)),
  });
  return (await response.json()).id;
}
function fakeStore(rows = []) {
  const recorded = [];
  return {
    recorded,
    async record(event) {
      recorded.push(event);
    },
    async questions(lectureId) {
      return rows.filter((row) => row.lecture_id === lectureId);
    },
  };
}
const learner = "00000000-0000-4000-8000-000000000001";

test("an opted-in question about a library lecture is recorded after the reply, without question text", async (t) => {
  const store = fakeStore();
  const { url, headers } = await studio(t, {
    env: { OPENAI_API_KEY: "test" },
    insights: store,
    provider: async () =>
      Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                ...plan,
                topic: "Path costs",
                question_tag: "Why one path costs less",
              }),
            },
          },
        ],
      }),
  });
  const lectureId = await upload(url, headers);
  const ask = (extra) =>
    fetch(url + "/teach", {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({
        authorized: true,
        question: "Why is B cheaper?",
        frame: "/9j/AAAA",
        board: { nodes: [], arrows: [] },
        history: [],
        ...extra,
      }),
    });
  const shared = { insights: true, lectureId, sessionId: learner, atSec: 3.21 };
  // Not opted in, and a lecture id that is not in the library.
  for (const extra of [
    {},
    { ...shared, insights: false },
    { ...shared, lectureId: "22222222-2222-4222-8222-222222222222" },
  ]) {
    const reply = await ask(extra);
    assert.equal(reply.status, 200);
    const body = await reply.json();
    assert.equal("topic" in body || "questionTag" in body, false);
  }
  assert.equal((await ask(shared)).status, 200);
  for (let i = 0; i < 50 && !store.recorded.length; i++)
    await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(store.recorded, [
    {
      lecture_id: lectureId,
      session_id: learner,
      at_sec: 3.2,
      topic: "Path costs",
      question_tag: "Why one path costs less",
      follow_up: false,
    },
  ]);
});

test("the insights endpoint aggregates a library lecture and explains missing setup", async (t) => {
  const unconfigured = await studio(t);
  const id = await upload(unconfigured.url, unconfigured.headers);
  const missing = await fetch(`${unconfigured.url}/lectures/${id}/insights`);
  assert.equal(missing.status, 503);
  assert.match((await missing.json()).error, /SUPABASE_URL/);

  const rows = [];
  const configured = await studio(t, {
    insights: fakeStore(rows),
    env: { LILY_INSIGHTS_MIN_LEARNERS: "2" },
  });
  const lectureId = await upload(configured.url, configured.headers);
  for (const n of [1, 2])
    rows.push({
      lecture_id: lectureId,
      session_id: `00000000-0000-4000-8000-00000000000${n}`,
      at_sec: 4,
      topic: "Path costs",
      follow_up: false,
    });
  const response = await fetch(
    `${configured.url}/lectures/${lectureId}/insights`,
  );
  assert.equal(response.status, 200);
  const summary = await response.json();
  assert.equal(summary.lecture.title, "lesson.webm");
  assert.equal(summary.minLearners, 2);
  assert.deepEqual(
    summary.topics.map((topic) => topic.topic),
    ["Path costs"],
  );
  assert.equal(
    (
      await fetch(
        `${configured.url}/lectures/33333333-3333-4333-8333-333333333333/insights`,
      )
    ).status,
    404,
  );
  assert.equal((await fetch(configured.url + "/insights")).status, 200);
});

test("an instructor upload is listed and seekable, including suffix and invalid ranges", async (t) => {
  const { url, headers } = await studio(t);
  const video = await readFile(
    new URL("./fixtures/lecture.webm", import.meta.url),
  );
  const upload = await fetch(url + "/lectures", {
    method: "POST",
    headers: {
      ...headers,
      "content-type": "video/webm",
      "x-lecture-name": encodeURIComponent("Week 1 – Vectors"),
    },
    body: video,
  });
  assert.equal(upload.status, 201);
  const lecture = await upload.json();
  assert.equal(lecture.title, "Week 1 – Vectors");
  assert.deepEqual(await (await fetch(url + "/lectures")).json(), [lecture]);
  const media = url + "/lectures/" + lecture.id;
  for (const [range, expected] of [
    ["bytes=0-7", video.subarray(0, 8)],
    ["bytes=-3", video.subarray(-3)],
  ]) {
    const res = await fetch(media, { headers: { range } });
    assert.equal(res.status, 206);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), expected);
  }
  assert.equal(
    (await fetch(media, { headers: { range: "bytes=999999-" } })).status,
    416,
  );
  assert.equal(
    (await fetch(media, { method: "HEAD" })).headers.get("content-length"),
    String(video.length),
  );
});

test("foreign origins, retired native clients and unrecognized hosts cannot submit requests", async (t) => {
  const { url, headers } = await studio(t);
  for (const path of ["/teach", "/lectures"]) {
    for (const denied of [
      { "x-lily-client": "macos" },
      { ...headers, origin: "https://example.org" },
      { origin: url },
    ]) {
      assert.equal(
        (await fetch(url + path, { method: "POST", headers: denied })).status,
        403,
      );
    }
  }
  // Node fetch generates Host itself. Send an explicit Host with the HTTP client.
  const { get } = await import("node:http");
  const [res] = await once(
    get(url, { headers: { host: "elsewhere.invalid" } }),
    "response",
  );
  assert.equal(res.statusCode, 403);
  res.resume();
});

test("unsupported and empty uploads leave the lecture list empty", async (t) => {
  const { url, headers } = await studio(t);
  for (const [type, status] of [
    ["text/html", 415],
    ["video/webm", 400],
  ]) {
    const res = await fetch(url + "/lectures", {
      method: "POST",
      headers: { ...headers, "content-type": type, "x-lecture-name": "lesson" },
    });
    assert.equal(res.status, status);
  }
  assert.deepEqual(await (await fetch(url + "/lectures")).json(), []);
});

test("Supabase configuration exposes only public settings and disables the local tutoring route", async (t) => {
  const server = createStudio({
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "https://lily-test.supabase.co/",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
      OPENAI_API_KEY: "synthetic-secret",
    },
    provider() {
      assert.fail("Configured studio called its local provider.");
    },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = "http://127.0.0.1:" + server.address().port;
  const config = await fetch(base + "/studio-config.json");
  assert.deepEqual(await config.json(), {
    auth: { url: "https://lily-test.supabase.co", key: "sb_publishable_test" },
    localLibrary: true,
  });
  assert.match(
    config.headers.get("content-security-policy"),
    /connect-src 'self' https:\/\/lily-test\.supabase\.co;/,
  );
  const result = await fetch(base + "/teach", {
    method: "POST",
    headers: {
      origin: base,
      "x-lily-client": "lecture-web",
      "content-type": "application/json",
    },
    body: "{}",
  });
  assert.equal(result.status, 403);
});
