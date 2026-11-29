// Generates a lecture's transcript and slide timeline. Every database and
// Storage call uses the caller's own token, so row-level security decides what
// they may read and write.
import { transcribe } from "../_shared/transcribe.mjs";
import { syncLecture } from "../_shared/sync.mjs";

const lectureId = /^[a-f0-9-]{36}$/;

export function createIngestHandler(env, fetchUpstream = fetch) {
  const headers = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers":
      "apikey, authorization, content-type, x-client-info",
    "access-control-allow-methods": "POST, OPTIONS",
    "cache-control": "no-store",
  };
  const reply = (status, body) => Response.json(body, { status, headers });

  return async (request) => {
    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return reply(405, { error: "Use POST." });
    const authorization = request.headers.get("authorization") ?? "";
    const apikey = request.headers.get("apikey");
    if (!authorization.startsWith("Bearer ") || !apikey)
      return reply(401, { error: "Sign in to process lectures." });
    if (!env.ELEVENLABS_API_KEY || !env.OPENAI_API_KEY || !env.SUPABASE_URL)
      return reply(503, { error: "Transcription is not configured." });
    let id, force;
    try {
      ({ lectureId: id, force } = await request.json());
    } catch {
      return reply(400, { error: "Invalid request." });
    }
    if (!lectureId.test(id ?? ""))
      return reply(400, { error: "Invalid lecture." });

    async function call(path, options = {}) {
      const response = await fetchUpstream(new URL(path, env.SUPABASE_URL), {
        ...options,
        headers: {
          authorization,
          apikey,
          "content-type": "application/json",
          ...options.headers,
        },
      });
      if (!response.ok)
        throw new Error(
          `Database or storage request failed with HTTP ${response.status}.`,
        );
      const text = await response.text();
      return text ? JSON.parse(text) : null;
    }
    const table = (name, query = "") => `/rest/v1/${name}${query}`;
    const mine = `?lecture_id=eq.${id}`;
    // One database function deletes and inserts in a single transaction, so a
    // failed attempt keeps the previous timeline and never leaves a partial one.
    async function replace(name, rows) {
      await call(`/rest/v1/rpc/replace_${name}`, {
        method: "POST",
        body: JSON.stringify({ lecture: id, items: rows }),
      });
    }
    // The API returns at most 1,000 rows per request.
    async function all(name, query) {
      const result = [];
      for (let offset = 0; ; offset += 1000) {
        const page = await call(
          table(name, `${mine}&${query}&offset=${offset}&limit=1000`),
        );
        result.push(...page);
        if (page.length < 1000) return result;
      }
    }
    const setStatus = (status, error = null) =>
      call(table("lecture_ingestions", "?on_conflict=lecture_id"), {
        method: "POST",
        headers: { prefer: "resolution=merge-duplicates" },
        body: JSON.stringify({
          lecture_id: id,
          status,
          error: error?.slice(0, 300) ?? null,
          updated_at: new Date().toISOString(),
        }),
      });

    try {
      const user = await call("/auth/v1/user");
      const [lecture] = await call(
        table(
          "lectures",
          `?id=eq.${id}&owner=eq.${user.id}&published_at=not.is.null&select=id,video_path`,
        ),
      );
      if (!lecture)
        return reply(403, {
          error: "Only the lecture's professor can process it.",
        });
      await setStatus("running");
    } catch {
      return reply(502, { error: "Could not start processing. Try again." });
    }

    try {
      // Saved cues are reused, so a retry never pays for transcription twice.
      let cues = force
        ? []
        : await all(
            "lecture_cues",
            "select=start_sec,end_sec,body&order=start_sec",
          );
      if (!cues.length) {
        const [{ video_path }] = await call(
          table("lectures", `?id=eq.${id}&select=video_path`),
        );
        const { signedURL } = await call(
          `/storage/v1/object/sign/lectures/${video_path}`,
          { method: "POST", body: JSON.stringify({ expiresIn: 600 }) },
        );
        cues = await transcribe(
          { url: new URL("/storage/v1" + signedURL, env.SUPABASE_URL).href },
          env,
          fetchUpstream,
          AbortSignal.timeout(120000),
        );
        await replace("lecture_cues", cues);
      }
      const slides = await call(
        table("lecture_slides", mine + "&select=page,body&order=page"),
      );
      const segments = await syncLecture(
        cues,
        slides,
        env,
        fetchUpstream,
        AbortSignal.timeout(60000),
      );
      await replace("lecture_segments", segments);
      await setStatus("ready");
      return reply(200, {
        status: "ready",
        cues: cues.length,
        segments: segments.length,
      });
    } catch (error) {
      const message =
        error?.name === "TimeoutError"
          ? "Processing took too long. Retry to continue."
          : error?.message || "Processing failed.";
      await setStatus("failed", message).catch(() => {});
      return reply(502, { error: message });
    }
  };
}
