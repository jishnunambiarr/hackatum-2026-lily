import http from "node:http";
import { teach } from "./src/teach.mjs";

http.createServer(async (request, response) => {
  const reply = (status, body) => {
    response.writeHead(status, {"content-type":"application/json","cache-control":"no-store"});
    response.end(body);
  };
  if (request.method !== "POST" || request.url !== "/teach" || request.headers.host !== "127.0.0.1:8787" ||
      request.headers.origin || request.headers["x-lily-client"] !== "macos" || request.headers["content-type"] !== "application/json") {
    return reply(403, '{"error":"Use the Lily app."}');
  }
  const abort = new AbortController();
  response.on("close", () => abort.abort());
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 2500000) return reply(413, '{"error":"Frame is too large."}');
      chunks.push(chunk);
    }
    const result = await teach(JSON.parse(Buffer.concat(chunks)), process.env, fetch,
      AbortSignal.any([abort.signal, AbortSignal.timeout(55000)]));
    reply(result.status, await result.text());
  } catch { if (!response.destroyed) reply(400, '{"error":"Invalid request."}'); }
}).listen(8787, "127.0.0.1", () => console.log("Lily gateway listening on 127.0.0.1:8787"));
