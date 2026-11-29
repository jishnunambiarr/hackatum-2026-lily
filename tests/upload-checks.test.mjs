import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  MAX_LECTURE_BYTES,
  MAX_VIDEO_BYTES,
  UploadError,
  checkSlides,
  checkVideo,
  cuesToVtt,
  titleFromFilename,
} from "../worker/web/upload-checks.mjs";

const webm = await readFile(
  new URL("./fixtures/lecture.webm", import.meta.url),
);
const mp4Header = Buffer.from([
  0,
  0,
  0,
  0x18,
  ...Buffer.from("ftypisom"),
  0,
  0,
  2,
  0,
]);
const quickTimeHeader = Buffer.from([
  0,
  0,
  0,
  0x14,
  ...Buffer.from("ftypqt  "),
  0,
  0,
  2,
  0,
]);
const file = (parts, name, type = "") => new File(parts, name, { type });

test("MP4 and WebM videos the player can use are accepted", async () => {
  assert.deepEqual(await checkVideo(file([webm], "week1.webm", "video/webm")), {
    type: "video/webm",
  });
  assert.deepEqual(await checkVideo(file([mp4Header], "week1.MP4")), {
    type: "video/mp4",
  });
});

test("videos with the wrong format, contents or size are refused", async () => {
  const cases = [
    [
      file([quickTimeHeader], "lecture.mov", "video/quicktime"),
      /\.mp4 or \.webm/,
    ],
    [file([webm], "lecture.mkv"), /\.mp4 or \.webm/],
    [file([webm], "lecture"), /\.mp4 or \.webm/],
    [file(["plain text"], "notes.mp4", "text/plain"), /doesn't match/],
    [file(["plain text, renamed"], "notes.mp4"), /isn't a real \.mp4/],
    [file([quickTimeHeader], "renamed.mp4"), /isn't a real \.mp4/],
    [file([mp4Header], "swapped.webm"), /isn't a real \.webm/],
    [file([], "empty.webm"), /empty/],
    [
      file([new Uint8Array(MAX_VIDEO_BYTES + 1)], "huge.webm", "video/webm"),
      /50 MB or smaller/,
    ],
  ];
  for (const [input, message] of cases)
    await assert.rejects(checkVideo(input), (error) => {
      assert.ok(error instanceof UploadError, input.name);
      assert.match(error.message, message, input.name);
      return true;
    });
});

test("a 50 MB video is still within the limit", async () => {
  const exact = new Uint8Array(MAX_VIDEO_BYTES);
  exact.set(webm.subarray(0, 12));
  await assert.doesNotReject(checkVideo(file([exact], "exact.webm")));
});

test("slides must be a real PDF that fits with the video", async () => {
  const pdf = (bytes) => {
    const data = new Uint8Array(bytes);
    data.set(Buffer.from("%PDF-1.7"));
    return data;
  };
  await assert.doesNotReject(
    checkSlides(file([pdf(100)], "week1.PDF"), 40 * 1024 * 1024),
  );
  await assert.rejects(checkSlides(file([pdf(100)], "week1.pptx"), 1), /\.pdf/);
  await assert.rejects(
    checkSlides(file(["plain text"], "notes.pdf"), 1),
    /isn't a real PDF/,
  );
  await assert.rejects(
    checkSlides(
      file([pdf(MAX_LECTURE_BYTES - MAX_VIDEO_BYTES + 1)], "a.pdf"),
      MAX_VIDEO_BYTES,
    ),
    /75 MB or smaller/,
  );
});

test("generated cues become WebVTT captions", () => {
  assert.equal(
    cuesToVtt([{ start_sec: 1603, end_sec: "1608.5", body: "A --> B" }]),
    "WEBVTT\n\n00:26:43.000 --> 00:26:48.500\nA -> B\n",
  );
});

test("titles default to the filename without its extension", () => {
  assert.equal(titleFromFilename("Week 1 – Vectors.mp4"), "Week 1 – Vectors");
  assert.equal(titleFromFilename(".webm"), ".webm");
});
