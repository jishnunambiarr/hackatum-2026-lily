import { cp, mkdir, writeFile } from "node:fs/promises";
import { readSupabaseConfig } from "../worker/studio-config.mjs";

const root = new URL("../", import.meta.url);
const dist = new URL("dist/", root);
const auth = readSupabaseConfig(process.env);
if (auth && !new URL(auth.url).hostname.endsWith(".supabase.co")) {
  throw new Error(
    "Use the Supabase project’s *.supabase.co URL for the Vercel build.",
  );
}

await cp(new URL("worker/web/", root), dist, { recursive: true });
await mkdir(new URL("vendor/", dist), { recursive: true });
await cp(
  new URL("node_modules/@supabase/supabase-js/dist/umd/supabase.js", root),
  new URL("vendor/supabase.js", dist),
);
await writeFile(
  new URL("studio-config.json", dist),
  JSON.stringify({ auth, localLibrary: false }),
);
