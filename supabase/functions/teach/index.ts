import { createTeachHandler } from "./handler.mjs";

Deno.serve(createTeachHandler(Deno.env.toObject()));
