import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const files = new Map([
  ["/", ["index.html", "text/html"]],
  ["/lecture.js", ["lecture.js", "text/javascript"]],
  ["/drawing.js", ["drawing.js", "text/javascript"]],
  ["/narration.js", ["narration.js", "text/javascript"]],
  ["/voice-input.js", ["voice-input.js", "text/javascript"]],
  ["/images/lily.png", ["images/lily.png", "image/png"]],
  ["/catalog.json", ["catalog.json", "application/json"]],
  ["/lecture.css", ["lecture.css", "text/css"]],
  ["/auth.js", ["auth.js", "text/javascript"]],
  ["/professor.js", ["professor.js", "text/javascript"]],
  ["/insights.js", ["insights.js", "text/javascript"]],
  ["/insights-summary.mjs", ["insights-summary.mjs", "text/javascript"]],
  ["/course-insights.js", ["course-insights.js", "text/javascript"]],
  ["/upload-checks.mjs", ["upload-checks.mjs", "text/javascript"]],
  ["/studio-config.json", ["studio-config.json", "application/json"]],
  ["/vendor/supabase.js", ["vendor/supabase.js", "text/javascript"]],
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
  files.set(`/images/${name}.svg`, [`images/${name}.svg`, "image/svg+xml"]);
}
const { headers } = JSON.parse(
  await readFile(new URL("../../vercel.json", import.meta.url), "utf8"),
);

createServer(async (req, res) => {
  const file = files.get(req.url);
  if (!file) return res.writeHead(404).end();
  for (const { source, headers: routeHeaders } of headers) {
    if (source === "/(.*)" || source === req.url) {
      for (const { key, value } of routeHeaders) res.setHeader(key, value);
    }
  }
  const [name, type] = file;
  try {
    const body = await readFile(new URL("../../dist/" + name, import.meta.url));
    res.writeHead(200, { "content-type": type }).end(body);
  } catch {
    res.writeHead(500).end();
  }
}).listen(18788, "127.0.0.1");
