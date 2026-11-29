import { createIngestHandler } from "./handler.mjs";

Deno.serve(createIngestHandler(Deno.env.toObject()));
