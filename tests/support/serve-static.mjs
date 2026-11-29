import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { webFile } from "../../worker/web-files.mjs";

// Serves the Vercel build output with the headers vercel.json declares.
const dist = new URL("../../dist/", import.meta.url);
const { headers } = JSON.parse(
  await readFile(new URL("../../vercel.json", import.meta.url), "utf8"),
);

createServer(async (req, res) => {
  const file = webFile(dist, req.url);
  if (!file) return res.writeHead(404).end();
  for (const { source, headers: routeHeaders } of headers) {
    if (source === "/(.*)" || source === req.url) {
      for (const { key, value } of routeHeaders) res.setHeader(key, value);
    }
  }
  try {
    const body = await readFile(file.path);
    res.writeHead(200, { "content-type": file.type }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(18788, "127.0.0.1");
