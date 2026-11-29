import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  MAX_TRANSCRIPT_BYTES,
  MAX_VIDEO_BYTES,
  UploadError,
  checkVideo,
  readTranscript,
  titleFromFilename,
  toWebVtt,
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

test("WebVTT transcripts are validated and kept", () => {
  const vtt =
    "﻿WEBVTT - Week 1\r\n\r\n1\r\n00:00.000 --> 00:02.500 align:start\r\nVectors\r\n\r\n01:00:00.000 --> 01:00:01.000\r\nEnd";
  assert.equal(
    toWebVtt("week1.VTT", vtt),
    "WEBVTT - Week 1\n\n1\n00:00.000 --> 00:02.500 align:start\nVectors\n\n01:00:00.000 --> 01:00:01.000\nEnd\n",
  );
});

test("SubRip transcripts are converted to WebVTT", () => {
  const srt =
    "1\n00:00:01,000 --> 00:00:02,000\nFirst line\nsecond line\n\n2\n0:00:03,250 --> 0:00:04,000\nA --> B\n\n";
  assert.equal(
    toWebVtt("week1.srt", srt),
    "WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nFirst line\nsecond line\n\n00:00:03.250 --> 00:00:04.000\nA -> B\n",
  );
});

test("unparseable transcripts are refused with the reason", () => {
  const cases = [
    ["notes.txt", "WEBVTT\n\n00:00.000 --> 00:01.000\nHi", /\.vtt or \.srt/],
    ["a.vtt", "00:00.000 --> 00:01.000\nHi", /must start with a "WEBVTT"/],
    ["a.vtt", "WEBVTT\n\nJust some text", /no timed captions/],
    [
      "a.vtt",
      "WEBVTT\n\n00:00.000 --> 0:01\nHi",
      /Line 3 .* invalid timestamp/,
    ],
    ["a.vtt", "WEBVTT\n\n00:05.000 --> 00:01.000\nHi", /invalid timestamp/],
    ["a.srt", "1\n00:00:01 --> 00:00:02\nHi", /Caption 1 .* valid timestamp/],
    ["a.srt", "1\n00:00:01,000 --> 00:00:02,000\n", /Caption 1 .* text/],
    ["a.srt", "1\n00:00:03,000 --> 00:00:02,000\nHi", /ends before it starts/],
    ["a.srt", "\n\n", /no timed captions/],
  ];
  for (const [name, text, message] of cases)
    assert.throws(() => toWebVtt(name, text), message, name + ": " + text);
});

test("transcripts over 1 MB are refused before parsing", async () => {
  const big = file([new Uint8Array(MAX_TRANSCRIPT_BYTES + 1)], "big.vtt");
  await assert.rejects(readTranscript(big), /1 MB or smaller/);
  const blob = await readTranscript(
    file(["WEBVTT\n\n00:00.000 --> 00:01.000\nHi\n"], "ok.vtt"),
  );
  assert.equal(blob.type, "text/vtt");
});

test("titles default to the filename without its extension", () => {
  assert.equal(titleFromFilename("Week 1 – Vectors.mp4"), "Week 1 – Vectors");
  assert.equal(titleFromFilename(".webm"), ".webm");
});
