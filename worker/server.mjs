import { readFile } from "node:fs/promises";
import http from "node:http";
import { readSupabaseConfig } from "./studio-config.mjs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { teach } from "../supabase/functions/_shared/teach.mjs";
import {
  lectureId,
  listLectures,
  streamLecture,
  uploadLecture,
} from "./library.mjs";

const pages = new Map([
  ["/", ["index.html", "text/html"]],
  ["/lecture.js", ["lecture.js", "text/javascript"]],
  ["/drawing.js", ["drawing.js", "text/javascript"]],
  ["/narration.js", ["narration.js", "text/javascript"]],
  ["/voice-input.js", ["voice-input.js", "text/javascript"]],
  ["/images/lily.png", ["images/lily.png", "image/png"]],
  ["/lecture.css", ["lecture.css", "text/css"]],
  ["/auth.js", ["auth.js", "text/javascript"]],
  ["/professor.js", ["professor.js", "text/javascript"]],
  ["/insights.js", ["insights.js", "text/javascript"]],
  ["/insights-summary.mjs", ["insights-summary.mjs", "text/javascript"]],
  ["/course-insights.js", ["course-insights.js", "text/javascript"]],
  ["/upload-checks.mjs", ["upload-checks.mjs", "text/javascript"]],
  ["/catalog.json", ["catalog.json", "application/json"]],
]);
for (const name of [
  "ai",
  "calculus",
  "systems",
  "learning",
  "algebra",
  "networks",
  "library",
]) {
  pages.set(`/images/${name}.svg`, [`images/${name}.svg`, "image/svg+xml"]);
}

export function createStudio({
  library = resolve(".lily-library"),
  env = process.env,
  provider = fetch,
} = {}) {
  const authConfig = readSupabaseConfig(env);
  const connect = authConfig ? " " + authConfig.url : "";
  const server = http.createServer(async (request, response) => {
    function json(status, body) {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    }
    const host = "127.0.0.1:" + server.address().port;
    response.setHeader("cache-control", "no-store");
    response.setHeader("x-content-type-options", "nosniff");
    response.setHeader("cross-origin-resource-policy", "same-origin");
    response.setHeader(
      "content-security-policy",
      `default-src 'self'; connect-src 'self'${connect}; media-src 'self' blob:${connect}; object-src 'none'; frame-ancestors 'none'; base-uri 'none'`,
    );
    if (request.headers.host !== host)
      return json(403, { error: "Unknown host." });
    try {
      if (request.method === "GET" && request.url === "/studio-config.json")
        return json(200, { auth: authConfig, localLibrary: !authConfig });
      if (
        request.method === "GET" &&
        request.url === "/vendor/supabase.js" &&
        authConfig
      ) {
        const content = await readFile(
          new URL(
            "../node_modules/@supabase/supabase-js/dist/umd/supabase.js",
            import.meta.url,
          ),
        );
        response.writeHead(200, {
          "content-type": "text/javascript; charset=utf-8",
        });
        return response.end(content);
      }
      if (request.method === "GET" && pages.has(request.url)) {
        const [name, type] = pages.get(request.url);
        const content = await readFile(
          new URL("./web/" + name, import.meta.url),
        );
        response.writeHead(200, { "content-type": type + "; charset=utf-8" });
        return response.end(content);
      }
      // With Supabase configured, lectures live in Supabase Storage behind roles.
      // The unauthenticated local library would bypass them.
      if (authConfig && /^\/lectures(?:\/|$)/.test(request.url))
        return json(404, {
          error: "Lectures are served from Supabase in this studio.",
        });
      if (request.method === "GET" && request.url === "/lectures")
        return json(200, await listLectures(library));
      const id = request.url.slice("/lectures/".length);
      if (
        ["GET", "HEAD"].includes(request.method) &&
        request.url.startsWith("/lectures/") &&
        lectureId.test(id)
      ) {
        return await streamLecture(request, response, library, id);
      }
      if (
        request.method !== "POST" ||
        !["/teach", "/lectures"].includes(request.url)
      )
        return json(404, { error: "Unknown route." });
      if (
        request.headers.origin !== "http://" + host ||
        request.headers["x-lily-client"] !== "lecture-web"
      ) {
        return json(403, { error: "Open Lily in this browser." });
      }
      if (request.url === "/lectures") {
        const result = await uploadLecture(request, library);
        return json(result.status, await result.json());
      }
      if (authConfig)
        return json(403, { error: "Sign in to ask Lily through Supabase." });
      if (request.headers["content-type"] !== "application/json")
        return json(415, { error: "Expected JSON." });
      const abort = new AbortController();
      response.on("close", () => abort.abort());
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > 2500000) return json(413, { error: "Frame is too large." });
        chunks.push(chunk);
      }
      let input;
      try {
        input = JSON.parse(Buffer.concat(chunks));
      } catch {
        return json(400, { error: "Invalid request." });
      }
      const result = await teach(
        input,
        env,
        provider,
        AbortSignal.any([abort.signal, AbortSignal.timeout(55000)]),
      );
      if (!response.destroyed) json(result.status, await result.json());
    } catch {
      if (!response.destroyed && !response.headersSent)
        json(500, { error: "Could not read or save the lecture. Retry." });
    }
  });
  return server;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const port = Number(process.env.LILY_PORT || 8787);
  const studio = createStudio({ library: process.env.LILY_LIBRARY_DIR });
  studio.on("error", (error) => {
    console.error(
      error.code === "EADDRINUSE"
        ? `Port ${port} is in use. Open the existing Lily studio or choose another LILY_PORT.`
        : error.message,
    );
    process.exitCode = 1;
  });
  studio.listen(port, "127.0.0.1", () =>
    console.log(`Open http://127.0.0.1:${studio.address().port}/`),
  );
}
