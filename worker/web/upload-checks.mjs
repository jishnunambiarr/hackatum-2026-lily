// Upload checks shared by the professor page and the Node tests.
// Keep the limits in sync with the lecture library and ingestion migrations.
const MiB = 1024 * 1024;
export const MAX_VIDEO_BYTES = 50 * MiB;
export const MAX_SLIDES_BYTES = 50 * MiB;
export const MAX_LECTURE_BYTES = 75 * MiB;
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

// Slides share the lecture's 75 MB with the video.
export async function checkSlides(file, videoBytes) {
  if (extension(file.name) !== "pdf")
    throw new UploadError("Slides must be a .pdf file.");
  if (!file.size) throw new UploadError("These slides are empty.");
  if (file.size > MAX_SLIDES_BYTES)
    throw new UploadError(
      `These slides are ${formatBytes(file.size)}. A slide file must be 50 MB or smaller.`,
    );
  if (videoBytes + file.size > MAX_LECTURE_BYTES)
    throw new UploadError(
      `The video and slides are ${formatBytes(videoBytes + file.size)} together. A lecture must be 75 MB or smaller.`,
    );
  const header = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...header) !== "%PDF-")
    throw new UploadError("This file isn't a real PDF.");
}

const stamp = (seconds) => {
  const ms = Math.round(seconds * 1000);
  const pad = (value, size = 2) => String(value).padStart(size, "0");
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
};

// WebVTT captions for the player from the generated cues.
export function cuesToVtt(cues) {
  return (
    "WEBVTT\n\n" +
    cues
      .map(
        (cue) =>
          `${stamp(Number(cue.start_sec))} --> ${stamp(Number(cue.end_sec))}\n` +
          cue.body.replaceAll("-->", "->"),
      )
      .join("\n\n") +
    "\n"
  );
}
