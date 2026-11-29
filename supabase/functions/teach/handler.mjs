import { teach } from "../_shared/teach.mjs";

const maxBodyBytes = 2_500_000;
const bearerJwt = /^Bearer ey[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i;

export function createTeachHandler(env, fetchUpstream = fetch) {
  return async (request) => {
    // Cross-origin browser calls send a bearer token with credentials omitted.
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "apikey, authorization, content-type",
      "access-control-allow-methods": "POST, OPTIONS",
      "cache-control": "no-store",
    };
    const error = (status, message) =>
      Response.json({ error: message }, { status, headers });
    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return error(405, "Use POST to ask Lily.");

    const authorization = request.headers.get("authorization") ?? "";
    const apikey = request.headers.get("apikey");
    if (!bearerJwt.test(authorization) || !apikey)
      return error(401, "Sign in to ask Lily.");
    if (!env.SUPABASE_URL) return error(503, "Supabase Auth is unavailable.");
    try {
      const result = await fetchUpstream(
        new URL("/auth/v1/user", env.SUPABASE_URL),
        {
          headers: { authorization, apikey },
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
        },
      );
      if (result.status >= 500)
        return error(503, "Supabase Auth is unavailable.");
      if (!result.ok)
        return error(401, "Your session expired. Sign in and try again.");
      const user = await result.json();
      if (!user.id || user.is_anonymous === true)
        return error(401, "Sign in to ask Lily.");
    } catch {
      return error(503, "Could not check your session. Try again.");
    }

    if (
      request.headers.get("content-type")?.split(";")[0].trim() !==
      "application/json"
    )
      return error(415, "Expected JSON.");
    if (Number(request.headers.get("content-length")) > maxBodyBytes)
      return error(413, "Frame is too large.");
    let input;
    try {
      let size = 0;
      const decoder = new TextDecoder();
      let body = "";
      for await (const chunk of request.body ?? []) {
        size += chunk.byteLength;
        if (size > maxBodyBytes) return error(413, "Frame is too large.");
        body += decoder.decode(chunk, { stream: true });
      }
      input = JSON.parse(body + decoder.decode());
    } catch {
      return error(400, "Invalid request.");
    }
    const result = await teach(
      input,
      env,
      fetchUpstream,
      AbortSignal.any([request.signal, AbortSignal.timeout(55000)]),
    );
    for (const [name, value] of Object.entries(headers))
      result.headers.set(name, value);
    return result;
  };
}
