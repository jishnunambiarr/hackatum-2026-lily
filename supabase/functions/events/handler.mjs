// Receives viewing events from the browser collector (worker/web/collect.js)
// and stores watched spans for the professor's insights (#31, task 3.2).
//
//   POST /functions/v1/events
//   { "v": 1, "events": [{ "v": 1, "type": "watch_span",
//       "surface": { "kind": "lecture", "id": "<lecture uuid>" },
//       "sessionId": "…", "at": 12.5, "to": 73, "occurredAt": "…" }] }
//
// Event version 1 is the architecture's C8 shape; only watch_span is stored
// for now and other types are ignored. The caller's session decides which
// lectures they may report on, and the server derives the learner key, so a
// browser can neither pick its pseudonym nor write spans for a lecture it
// cannot open. Answers 202 { stored } once the spans are written.
import { serviceDb, userDb } from "../_shared/db.mjs";
import { createLearnerKeys } from "../_shared/learner-key.mjs";

const maxBodyBytes = 64_000;
const maxEvents = 200;
const maxLectures = 5;
const minSpanSec = 1;
const bearerJwt = /^Bearer ey[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const seconds = (value) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.round(Math.min(value, 86400) * 10) / 10
    : null;

// The watched spans in a batch, grouped by lecture. Invalid events are dropped.
export function spansByLecture(body) {
  if (body?.v !== 1 || !Array.isArray(body.events)) return null;
  if (body.events.length > maxEvents) return null;
  const lectures = new Map();
  for (const event of body.events) {
    if (event?.v !== 1 || event.type !== "watch_span") continue;
    if (event.surface?.kind !== "lecture" || !uuid.test(event.surface.id ?? ""))
      continue;
    const start = seconds(event.at);
    const end = seconds(event.to);
    // Compared as whole tenths: 1.9 - 0.9 is just under 1 in floating point.
    if (
      start == null ||
      end == null ||
      Math.round(end * 10) - Math.round(start * 10) < minSpanSec * 10
    )
      continue;
    const id = event.surface.id.toLowerCase();
    if (!lectures.has(id)) lectures.set(id, []);
    lectures.get(id).push({ start_sec: start, end_sec: end });
  }
  return lectures;
}

export function createEventsHandler(env, fetchUpstream = fetch) {
  return async (request) => {
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "apikey, authorization, content-type",
      "access-control-allow-methods": "POST, OPTIONS",
      "cache-control": "no-store",
    };
    const reply = (status, body) => Response.json(body, { status, headers });
    const error = (status, message) => reply(status, { error: message });
    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return error(405, "Use POST.");

    const authorization = request.headers.get("authorization") ?? "";
    const apikey = request.headers.get("apikey");
    if (!bearerJwt.test(authorization) || !apikey)
      return error(401, "Sign in first.");
    const learnerKey = createLearnerKeys(env);
    const db = serviceDb(env, fetchUpstream);
    // Without a secret or service credentials nothing may be recorded.
    if (!learnerKey || !db) return error(503, "Recording is unavailable.");

    let user;
    try {
      const result = await fetchUpstream(
        new URL("/auth/v1/user", env.SUPABASE_URL),
        {
          headers: { authorization, apikey },
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
        },
      );
      if (result.status >= 500) return error(503, "Auth is unavailable.");
      if (!result.ok) return error(401, "Your session expired.");
      user = await result.json();
      if (!user.id || user.is_anonymous === true)
        return error(401, "Sign in first.");
    } catch {
      return error(503, "Could not check your session.");
    }

    if (
      request.headers.get("content-type")?.split(";")[0].trim() !==
      "application/json"
    )
      return error(415, "Expected JSON.");
    let lectures;
    try {
      const text = await request.text();
      if (new TextEncoder().encode(text).length > maxBodyBytes)
        return error(413, "Too many events.");
      lectures = spansByLecture(JSON.parse(text));
    } catch {
      lectures = null;
    }
    if (!lectures) return error(400, "Invalid events.");
    if (lectures.size > maxLectures) return error(400, "Too many lectures.");

    // Row-level security on lectures decides what the caller may open.
    const asCaller = userDb(env, authorization, apikey, fetchUpstream);
    const rows = [];
    for (const [lectureId, spans] of lectures) {
      const { data, error: denied } = await asCaller.select(
        "lectures",
        `id=eq.${lectureId}&select=id`,
        { signal: request.signal },
      );
      if (denied) return error(502, "Could not check the lecture.");
      if (!data?.length) return error(404, "Lecture not found.");
      const learner_key = await learnerKey(user.id, lectureId);
      for (const span of spans)
        rows.push({ lecture_id: lectureId, learner_key, ...span });
    }
    if (rows.length) {
      const { error: failed } = await db.insert("lecture_watch_spans", rows);
      if (failed) {
        console.error("Storing watch spans failed", failed);
        return error(502, "Could not store the events.");
      }
    }
    return reply(202, { stored: rows.length });
  };
}
