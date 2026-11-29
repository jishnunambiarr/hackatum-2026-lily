import { resolveMode } from "../_shared/modes.mjs";
import { recordUsage } from "../_shared/usage.mjs";
import { teach } from "../_shared/teach.mjs";
import { buildContext } from "../_shared/context.mjs";
import { createNarration } from "./narration.mjs";

const maxBodyBytes = 2_500_000;
const bearerJwt = /^Bearer ey[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i;

export function createTeachHandler(env, fetchUpstream = fetch) {
  const narration = createNarration(env, fetchUpstream);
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
    let user;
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
      user = await result.json();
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
    let result;
    if (input?.type === "narrate") {
      if (!narration) return error(503, "Lily’s voice is unavailable.");
      result = await narration.speak(input, user.id, request.signal);
    } else {
      const db = {
        async assignment(id) {
          if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))
            throw Error("Invalid assignment");
          const url = new URL("/rest/v1/assignments", env.SUPABASE_URL);
          url.searchParams.set("id", "eq." + id);
          url.searchParams.set("select", "kind");
          const response = await fetchUpstream(url, {
            headers: { authorization, apikey },
            signal: AbortSignal.timeout(8000),
          });
          if (!response.ok) throw Error("Assignment unavailable");
          const [row] = await response.json();

          return row;
        },
        async lecture(id) {
          const url = new URL("/rest/v1/lectures", env.SUPABASE_URL);
          url.search = new URLSearchParams({ id: "eq." + id, select: "id" });
          const response = await fetchUpstream(url, {
            headers: { authorization, apikey },
            signal: AbortSignal.timeout(8000),
          });
          return response.ok && (await response.json()).length === 1;
        },
        async record(body) {
          const key = env.SUPABASE_SERVICE_ROLE_KEY;
          if (!key) throw Error("Missing service key");
          const response = await fetchUpstream(
            new URL("/rest/v1/rpc/record_usage", env.SUPABASE_URL),
            {
              method: "POST",
              headers: {
                authorization: "Bearer " + key,
                apikey: key,
                "content-type": "application/json",
              },
              body: JSON.stringify(body),
              signal: AbortSignal.timeout(3000),
            },
          );
          if (!response.ok) throw Error("Usage unavailable");
        },
      };
      let policy = { mode: "explain", rule: "" };
      if (input?.context?.id) {
        try {
          policy = await resolveMode(db, input.context);
        } catch {
          return error(422, "Could not open the assignment for tutoring.");
        }
      }
      const signal = AbortSignal.any([
        request.signal,
        AbortSignal.timeout(55000),
      ]);
      // Read with the student's token, so row-level security decides access.
      const context =
        policy.mode === "explain"
          ? await buildContext(input, {
              supabaseUrl: env.SUPABASE_URL,
              headers: { authorization, apikey },
              fetchImpl: fetchUpstream,
              signal,
            })
          : null;
      let usage;
      result = await teach(
        input,
        env,
        fetchUpstream,
        signal,
        policy.rule,
        policy.mode === "explain"
          ? undefined
          : (value) => {
              usage = value;
            },
        context,
      );
      if (result.ok && usage)
        await recordUsage(db, {
          userId: user.id,
          assignmentId: input.context.id,
          mode: policy.mode,
          meta: usage,
        });
      if (narration && result.ok && input.voice === "elevenlabs") {
        const payload = await result.json();
        // Sign only validated narration. The model never supplies the authorization.
        payload.voiceGrants = await narration.authorizeSteps(
          payload.plan.steps,
          user.id,
        );
        result = Response.json(payload);
      }
    }
    for (const [name, value] of Object.entries(headers))
      result.headers.set(name, value);
    return result;
  };
}
