// Minimal PostgREST client for the Edge Functions, so they need no SDK.
//
//   serviceDb(env)          acts as the service role: bypasses row-level
//                           security, for writing insights and the cache.
//   userDb(env, auth, key)  acts as the caller: row-level security decides
//                           what they see, for checking lecture access.
//
// Each call resolves to { data } or { error }; nothing here throws.

const timeoutMs = 5000;

function client(env, headers, fetchUpstream) {
  const base = env.SUPABASE_URL;
  async function call(path, init, signal) {
    try {
      const response = await fetchUpstream(new URL(path, base), {
        ...init,
        headers: { ...headers, ...init.headers },
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
          : AbortSignal.timeout(timeoutMs),
      });
      const text = await response.text();
      const data = text ? JSON.parse(text) : null;
      if (!response.ok)
        return {
          error: { status: response.status, code: data?.code ?? null },
        };
      return { data };
    } catch (error) {
      return { error: { status: 0, code: error?.name ?? "network" } };
    }
  }
  return {
    // Inserts rows. onConflict names the unique columns whose duplicates are skipped.
    insert(table, rows, { onConflict, signal } = {}) {
      return call(
        `/rest/v1/${table}` +
          (onConflict ? `?on_conflict=${encodeURIComponent(onConflict)}` : ""),
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            prefer:
              "return=minimal" +
              (onConflict ? ",resolution=ignore-duplicates" : ""),
          },
          body: JSON.stringify(rows),
        },
        signal,
      );
    },
    // Calls a database function and returns its rows.
    rpc(name, args, { signal } = {}) {
      return call(
        `/rest/v1/rpc/${name}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(args),
        },
        signal,
      );
    },
    // Reads rows; query is a PostgREST query string such as "id=eq.1&select=id".
    select(table, query, { signal } = {}) {
      return call(`/rest/v1/${table}?${query}`, { method: "GET" }, signal);
    },
  };
}

// New Supabase secret keys are not JWTs and go only in the apikey header.
const bearer = (key) => (key.startsWith("ey") ? `Bearer ${key}` : undefined);

// Returns null when the function has no service credentials.
export function serviceDb(env, fetchUpstream = fetch) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!env.SUPABASE_URL || !key) return null;
  const headers = { apikey: key };
  if (bearer(key)) headers.authorization = bearer(key);
  return client(env, headers, fetchUpstream);
}

export function userDb(env, authorization, apikey, fetchUpstream = fetch) {
  return client(env, { authorization, apikey }, fetchUpstream);
}
