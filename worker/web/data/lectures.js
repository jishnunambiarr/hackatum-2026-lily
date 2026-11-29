// Every lecture read and write the pages make. Pages pass the store state and
// get plain objects back; they never call fetch or Supabase directly.
import {
  UploadError,
  checkVideo,
  formatBytes,
  readTranscript,
} from "../upload-checks.mjs";

const videoBucket = "lectures";
const captionBucket = "lecture-captions";

async function publishedLectures(state) {
  if (state.mode === "local") {
    const response = await fetch("/lectures");
    if (!response.ok) throw new Error("Could not load the library.");
    return (await response.json()).map((lecture) => ({
      ...lecture,
      source: "/lectures/" + lecture.id,
    }));
  }
  if (state.mode !== "supabase" || state.phase !== "ready") return [];
  const { data, error } = await state.client
    .from("lectures")
    .select("id,title,video_path,transcript_path")
    .not("published_at", "is", null)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data.map((lecture) => ({ ...lecture, remote: true, source: null }));
}

// Catalog entries may only point at media on this site.
function sameOrigin(source) {
  return typeof source === "string" &&
    source.startsWith("/") &&
    new URL(source, location.origin).origin === location.origin
    ? source
    : null;
}

// The demo catalog plus published lectures, with a status message to show.
export async function loadCatalog(state) {
  const response = await fetch("/catalog.json");
  if (!response.ok) throw new Error("Could not load the catalog.");
  const demos = await response.json();
  let published = [];
  let status = "";
  try {
    published = await publishedLectures(state);
    if (
      state.mode === "supabase" &&
      state.phase === "ready" &&
      !published.length
    )
      status = "No published lectures yet. Explore the demo courses below.";
  } catch {
    status =
      "Could not load published lectures. Refresh to retry. Demo courses are still available.";
  }
  const items = [
    ...published.map((lecture) => ({
      ...lecture,
      course: "Published lectures",
      semester: "Unassigned semester",
      poster: "/images/library.svg",
    })),
    ...demos.map((lecture) => ({
      ...lecture,
      source: lecture.demo ? null : sameOrigin(lecture.source),
    })),
  ];
  return { items, status };
}

// A private lecture's short-lived video URL and its captions.
export async function openRemoteLecture(state, lecture) {
  const storage = state.client.storage;
  const [signed, captions] = await Promise.all([
    storage.from(videoBucket).createSignedUrl(lecture.video_path, 3600),
    lecture.transcript_path
      ? storage.from(captionBucket).download(lecture.transcript_path)
      : null,
  ]);
  if (signed.error || captions?.error)
    throw new Error("Could not open this recording.");
  return { source: signed.data.signedUrl, captions: captions?.data ?? null };
}

export async function listMyLectures(state) {
  const { data, error } = await state.client
    .from("lectures")
    .select("id,title,published_at,video_bytes,transcript_bytes")
    .eq("owner", state.user.id)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}

export async function storageUsage(state) {
  const { data } = await state.client.rpc("lecture_storage_usage");
  return data?.[0] ?? null;
}

export async function deleteLecture(client, id) {
  const { data, error } = await client
    .from("lectures")
    .select("video_path,transcript_path")
    .eq("id", id)
    .single();
  if (error) return "Could not delete the lecture. Try again.";
  // Remove the files first: Storage only lets owners delete files of an existing lecture.
  const removals = [client.storage.from(videoBucket).remove([data.video_path])];
  if (data.transcript_path)
    removals.push(
      client.storage.from(captionBucket).remove([data.transcript_path]),
    );
  const removed = await Promise.all(removals);
  // Keep the row until both removals succeed: the Storage delete policy
  // needs it to authorize a retry, and its files still count against quota.
  if (removed.some((result) => result.error))
    return "Could not remove the lecture's files. Try deleting it again.";
  const deleted = await client.from("lectures").delete().eq("id", id);
  return deleted.error
    ? "Could not delete the lecture. Try again."
    : "Lecture deleted.";
}

function playsHere(file) {
  return new Promise((resolve, reject) => {
    const probe = document.createElement("video");
    const source = URL.createObjectURL(file);
    probe.muted = true;
    probe.preload = "auto";
    const finish = (ok) => {
      clearTimeout(timer);
      probe.onloadeddata = probe.onerror = null;
      probe.removeAttribute("src");
      probe.load();
      URL.revokeObjectURL(source);
      if (ok) resolve();
      else
        reject(
          new UploadError(
            "This browser can't play that video. Re-encode it as MP4 (H.264 video, AAC audio) or WebM (VP9 video, Opus audio).",
          ),
        );
    };
    const timer = setTimeout(() => finish(false), 20000);
    probe.onloadeddata = () => finish(probe.videoWidth > 0);
    probe.onerror = () => finish(false);
    probe.src = source;
  });
}

function databaseMessage(error) {
  if (error.code === "42501")
    return "Only professors and admins can upload lectures.";
  return error.message || "The upload was refused. Try again.";
}

// Reserve, upload, publish. Reports progress through say(text). Throws an
// UploadError with a message for the professor; cleans up a failed draft.
export async function uploadLecture(client, { title, video, transcript }, say) {
  let draft = null;
  try {
    say("Checking the video…");
    const { type } = await checkVideo(video);
    await playsHere(video);
    const captions = transcript ? await readTranscript(transcript) : null;
    const reserved = await client
      .from("lectures")
      .insert({
        title,
        video_type: type,
        video_bytes: video.size,
        transcript_bytes: captions?.size ?? null,
      })
      .select("id,video_path,transcript_path")
      .single();
    if (reserved.error) throw new UploadError(databaseMessage(reserved.error));
    draft = reserved.data;
    say(`Uploading the video (${formatBytes(video.size)})…`);
    const stored = await client.storage
      .from(videoBucket)
      // storage-js sends Blobs as multipart and ignores contentType, so
      // label the bytes with the verified type rather than the browser's guess.
      .upload(draft.video_path, video.slice(0, video.size, type));
    if (stored.error)
      throw new UploadError(
        "Storage refused the video: " + stored.error.message,
      );
    if (captions) {
      say("Uploading the transcript…");
      const storedCaptions = await client.storage
        .from(captionBucket)
        .upload(draft.transcript_path, captions, { contentType: "text/vtt" });
      if (storedCaptions.error)
        throw new UploadError(
          "Storage refused the transcript: " + storedCaptions.error.message,
        );
    }
    const published = await client.rpc("publish_lecture", {
      lecture: draft.id,
    });
    if (published.error) throw new UploadError(published.error.message);
    draft = null;
  } catch (error) {
    throw error instanceof UploadError
      ? error
      : new UploadError(
          "The upload failed. Check your connection and try again.",
        );
  } finally {
    if (draft) await deleteLecture(client, draft.id);
  }
}
