import { createEventsHandler } from "./handler.mjs";

Deno.serve(createEventsHandler(Deno.env.toObject()));
