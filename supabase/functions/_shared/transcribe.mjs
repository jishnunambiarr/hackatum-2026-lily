// ElevenLabs Scribe transcription and grouping of its words into timed cues.
const endpoint = "https://api.elevenlabs.io/v1/speech-to-text";

const round = (seconds) => Math.round(seconds * 10) / 10;

// A cue ends at a sentence end, a pause, or when it grows too long.
export function wordsToCues(words) {
  const cues = [];
  let open = null;
  function close() {
    if (!open) return;
    const body = open.body.replace(/\s+/g, " ").trim().slice(0, 1000);
    const start = round(open.start);
    const previous = cues.at(-1);
    // Start times are the database key, so cues sharing one are merged.
    if (body && previous?.start_sec === start) {
      previous.body = (previous.body + " " + body).slice(0, 1000);
      previous.end_sec = Math.max(previous.end_sec, round(open.end));
    } else if (body)
      cues.push({
        start_sec: start,
        end_sec: Math.max(round(open.end), round(start + 0.1)),
        body,
      });
    open = null;
  }
  for (const word of words ?? []) {
    if (word.type === "audio_event") continue;
    if (word.type === "spacing") {
      if (open) open.body += word.text;
      continue;
    }
    if (!Number.isFinite(word.start) || !Number.isFinite(word.end)) continue;
    if (open && word.start - open.end > 1.5) close();
    open ??= { start: word.start, end: word.end, body: "" };
    open.body += word.text;
    open.end = word.end;
    const length = open.end - open.start;
    if (
      (length >= 3 && /[.?!]$/.test(word.text)) ||
      length >= 12 ||
      open.body.length >= 220
    )
      close();
  }
  close();
  return cues;
}

// Transcribes media ElevenLabs can fetch itself (a signed URL), or a file.
export async function transcribe(
  { url, file },
  env,
  fetchImpl = fetch,
  signal,
) {
  const form = new FormData();
  form.append("model_id", env.ELEVENLABS_STT_MODEL_ID || "scribe_v2");
  form.append("tag_audio_events", "false");
  if (url) form.append("cloud_storage_url", url);
  else form.append("file", file, file.name || "lecture.mp4");
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: { "xi-api-key": env.ELEVENLABS_API_KEY },
    body: form,
    signal,
  });
  if (!response.ok)
    throw new Error(`Transcription failed with HTTP ${response.status}.`);
  const cues = wordsToCues((await response.json()).words);
  if (!cues.length) throw new Error("No speech was found in this lecture.");
  return cues;
}
