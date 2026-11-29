import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import test from "node:test";
import { createStudio } from "../worker/server.mjs";

async function studio(t) {
  const library = await mkdtemp(join(tmpdir(), "lily-http-"));
  const server = createStudio({ library, env: {} });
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
    localLibrary: false,
  });
  assert.match(
    config.headers.get("content-security-policy"),
    /connect-src 'self' https:\/\/lily-test\.supabase\.co;/,
  );
  assert.match(
    config.headers.get("content-security-policy"),
    /media-src 'self' blob: https:\/\/lily-test\.supabase\.co;/,
  );
  for (const [method, path] of [
    ["GET", "/lectures"],
    ["GET", "/lectures/00000000-0000-4000-8000-000000000000"],
    ["POST", "/lectures"],
  ]) {
    const lectures = await fetch(base + path, {
      method,
      headers: { origin: base, "x-lily-client": "lecture-web" },
    });
    assert.equal(lectures.status, 404, method + " " + path);
  }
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
