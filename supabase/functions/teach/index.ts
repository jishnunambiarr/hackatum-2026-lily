import { createTeachHandler } from "./handler.mjs";

Deno.serve(
  createTeachHandler(Deno.env.toObject(), fetch, (work: Promise<unknown>) =>
    // @ts-ignore EdgeRuntime is a global of the Supabase Edge Runtime.
    EdgeRuntime.waitUntil(work),
  ),
);
