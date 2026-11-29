// Upload checks shared by the professor page and the Node tests.
// Keep the limits in sync with supabase/migrations/*_roles_and_lecture_library.sql.
const MiB = 1024 * 1024;
export const MAX_VIDEO_BYTES = 50 * MiB;
export const MAX_TRANSCRIPT_BYTES = 1 * MiB;
export const STORAGE_BUDGET_BYTES = 900 * MiB;

const videoTypes = { mp4: "video/mp4", webm: "video/webm" };

export class UploadError extends Error {}

export function formatBytes(bytes) {
  return bytes >= MiB
    ? (bytes / MiB).toFixed(1) + " MB"
    : Math.round(bytes / 1024) + " KB";
}

function extension(name) {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

export function titleFromFilename(name) {
  const dot = name.lastIndexOf(".");
  return (dot > 0 ? name.slice(0, dot) : name).trim().slice(0, 200);
}

// Accepts only formats the studio player handles: MP4 or WebM, checked by
// extension, the browser-reported type and the file's own signature.
export async function checkVideo(file) {
  const ext = extension(file.name);
  const type = videoTypes[ext];
  if (!type)
    throw new UploadError(
      "Choose an .mp4 or .webm video. Other formats such as .mov, .mkv or .avi don't play in every browser.",
    );
  if (file.type && file.type !== type)
    throw new UploadError(
      `This file reports the type ${file.type}, which doesn't match its .${ext} extension.`,
    );
  if (!file.size) throw new UploadError("This video is empty.");
  if (file.size > MAX_VIDEO_BYTES)
    throw new UploadError(
      `This video is ${formatBytes(file.size)}. Videos must be 50 MB or smaller. Compress it or upload a shorter excerpt.`,
    );
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const ascii = (from, to) => String.fromCharCode(...header.subarray(from, to));
  const matches =
    type === "video/webm"
      ? header.length >= 4 &&
        header[0] === 0x1a &&
        header[1] === 0x45 &&
        header[2] === 0xdf &&
        header[3] === 0xa3
      : // QuickTime files also start with ftyp; its "qt  " brand is not MP4.
        ascii(4, 8) === "ftyp" && ascii(8, 12) !== "qt  ";
  if (!matches)
    throw new UploadError(
      `This file isn't a real .${ext} video, even though its name ends in .${ext}.`,
    );
  return { type };
}

const vttTime = /^(?:\d{2,}:)?[0-5]\d:[0-5]\d\.\d{3}$/;
const srtTiming =
  /^(\d{1,3}):([0-5]\d):([0-5]\d)[,.](\d{3})\s*-->\s*(\d{1,3}):([0-5]\d):([0-5]\d)[,.](\d{3})(?:\s.*)?$/;

function seconds(stamp) {
  const parts = stamp.split(":").map(Number);
  return parts.reduce((total, part) => total * 60 + part, 0);
}

function checkVtt(text) {
  const lines = text.split("\n");
  if (!/^WEBVTT(?:[ \t].*)?$/.test(lines[0]))
    throw new UploadError(
      'This .vtt transcript must start with a "WEBVTT" line.',
    );
  let cues = 0;
  lines.forEach((line, index) => {
    if (!line.includes("-->")) return;
    const [start, rest = ""] = line.split("-->").map((part) => part.trim());
    const end = rest.split(/\s+/)[0];
    if (
      !vttTime.test(start) ||
      !vttTime.test(end) ||
      seconds(start) >= seconds(end)
    )
      throw new UploadError(
        `Line ${index + 1} of the transcript has an invalid timestamp.`,
      );
    cues++;
  });
  if (!cues) throw new UploadError("This transcript has no timed captions.");
  return text.endsWith("\n") ? text : text + "\n";
}

function srtToVtt(text) {
  const cues = [];
  for (const block of text.split(/\n{2,}/)) {
    if (!block.trim()) continue;
    const lines = block.trim().split("\n");
    const timingIndex = /^\d+$/.test(lines[0].trim()) ? 1 : 0;
    const match = srtTiming.exec(lines[timingIndex]?.trim() ?? "");
    const caption = lines.slice(timingIndex + 1).join("\n");
    if (!match || !caption.trim())
      throw new UploadError(
        `Caption ${cues.length + 1} of the transcript is missing a valid timestamp or text.`,
      );
    const [, h1, m1, s1, ms1, h2, m2, s2, ms2] = match;
    const start = `${h1.padStart(2, "0")}:${m1}:${s1}.${ms1}`;
    const end = `${h2.padStart(2, "0")}:${m2}:${s2}.${ms2}`;
    if (seconds(start) >= seconds(end))
      throw new UploadError(
        `Caption ${cues.length + 1} of the transcript ends before it starts.`,
      );
    // "-->" inside caption text would start a new cue in WebVTT.
    cues.push(`${start} --> ${end}\n${caption.replaceAll("-->", "->")}`);
  }
  if (!cues.length)
    throw new UploadError("This transcript has no timed captions.");
  return "WEBVTT\n\n" + cues.join("\n\n") + "\n";
}

// Returns WebVTT text the player's <track> element can load.
export function toWebVtt(name, text) {
  const ext = extension(name);
  if (ext !== "vtt" && ext !== "srt")
    throw new UploadError("Choose a .vtt or .srt transcript.");
  const normalized = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  return ext === "vtt" ? checkVtt(normalized) : srtToVtt(normalized);
}

export async function readTranscript(file) {
  if (file.size > MAX_TRANSCRIPT_BYTES)
    throw new UploadError(
      `This transcript is ${formatBytes(file.size)}. Transcripts must be 1 MB or smaller.`,
    );
  const vtt = toWebVtt(file.name, await file.text());
  const blob = new Blob([vtt], { type: "text/vtt" });
  if (blob.size > MAX_TRANSCRIPT_BYTES)
    throw new UploadError(
      "This transcript is larger than 1 MB once converted to WebVTT.",
    );
  return blob;
}
