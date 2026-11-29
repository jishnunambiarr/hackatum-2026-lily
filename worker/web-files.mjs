// Maps a request path to a file inside a static web root, for the Node studio
// and the static test server. New pages need no registration.
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

// Returns { path, type } or null when the request is outside the root,
// names a dotfile or has an unknown extension.
export function webFile(rootUrl, requestUrl) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(requestUrl, "http://x").pathname);
  } catch {
    return null;
  }
  if (pathname === "/") pathname = "/index.html";
  if (pathname.split("/").some((part) => part.startsWith("."))) return null;
  const root = fileURLToPath(rootUrl);
  const path = resolve(root, "." + pathname);
  if (!path.startsWith(root.endsWith(sep) ? root : root + sep)) return null;
  const type = types[extname(path)];
  return type ? { path, type } : null;
}
