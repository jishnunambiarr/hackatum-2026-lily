import { cp, writeFile } from "node:fs/promises";
import { build } from "vite";
import { readSupabaseConfig } from "../worker/studio-config.mjs";
const root = new URL("../", import.meta.url);
const dist = new URL("dist/", root);
// The Node server supplies its own public configuration at runtime.
const auth = process.argv.includes("--local")
  ? null
  : readSupabaseConfig(process.env);
if (auth && !new URL(auth.url).hostname.endsWith(".supabase.co"))
  throw new Error(
    "Use the Supabase project’s *.supabase.co URL for the Vercel build.",
  );
await build();
await cp(new URL("worker/web/images/", root), new URL("images/", dist), {
  recursive: true,
});
await cp(
  new URL("worker/web/catalog.json", root),
  new URL("catalog.json", dist),
);
await writeFile(
  new URL("studio-config.json", dist),
  JSON.stringify({ auth, localLibrary: false }),
);
