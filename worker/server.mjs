import { readFile } from "node:fs/promises";
import http from "node:http";
import { readSupabaseConfig } from "./studio-config.mjs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { teach } from "../supabase/functions/_shared/teach.mjs";
import {
  insightEvent,
  summarize,
  supabaseInsights,
} from "../supabase/functions/_shared/insights.mjs";
import {
  lectureId,
  lectureInfo,
  listLectures,
  streamLecture,
  uploadLecture,
} from "./library.mjs";

const pages = new Map([
  ["/", ["index.html", "text/html"]],
  ["/lecture.js", ["lecture.js", "text/javascript"]],
  ["/lecture.css", ["lecture.css", "text/css"]],
  ["/auth.js", ["auth.js", "text/javascript"]],
  ["/insights", ["insights.html", "text/html"]],
  ["/insights.js", ["insights.js", "text/javascript"]],
]);
const insightsRoute = /^\/lectures\/([a-f0-9-]{36})\/insights$/;

export function createStudio({
  library = resolve(".lily-library"),
  env = process.env,
  provider = fetch,
  insights = supabaseInsights(env),
} = {}) {
  const authConfig = readSupabaseConfig(env);
  const connect = authConfig ? " " + authConfig.url : "";
  const minLearners = Math.max(
    1,
    Math.floor(Number(env.LILY_INSIGHTS_MIN_LEARNERS)) || 3,
  );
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
      `default-src 'self'; connect-src 'self'${connect}; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'`,
    );
    if (request.headers.host !== host)
      return json(403, { error: "Unknown host." });
    try {
      if (request.method === "GET" && request.url === "/studio-config.json")
        return json(200, { auth: authConfig, localLibrary: true });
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
      if (request.method === "GET" && request.url === "/lectures")
        return json(200, await listLectures(library));
      const insightsMatch = insightsRoute.exec(request.url);
      if (request.method === "GET" && insightsMatch) {
        const lecture = await lectureInfo(library, insightsMatch[1]);
        if (!lecture) return json(404, { error: "Unknown lecture." });
        if (!insights)
          return json(503, {
            error:
              "Set SUPABASE_URL and SUPABASE_SECRET_KEY in .env and restart the studio.",
          });
        let rows;
        try {
          rows = await insights.questions(
            lecture.id,
            AbortSignal.timeout(15000),
          );
        } catch (error) {
          console.warn("Could not load question insights:", error.message);
          return json(502, {
            error: "Could not load question insights from Supabase. Retry.",
          });
        }
        return json(200, {
          lecture: { id: lecture.id, title: lecture.title },
          ...summarize(rows, minLearners),
        });
      }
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
      // The topic and question tag stay on the server; the browser contract is unchanged.
      const { topic, questionTag, ...reply } = await result.json();
      if (!response.destroyed) json(result.status, reply);
      // Record after replying so storage never delays or breaks an explanation.
      const event =
        result.status === 200 && insights
          ? insightEvent(input, topic, questionTag)
          : null;
      if (event && (await lectureInfo(library, event.lecture_id))) {
        await insights
          .record(event, AbortSignal.timeout(10000))
          .catch((error) =>
            console.warn("Could not record a question insight:", error.message),
          );
      }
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
