# Authenticate tutoring through Supabase

**Proposed for review.** [Feature spec](../specs/supabase-tutoring.md) · [Browser studio decision](003-live-drawing-playback.md)

Lily currently runs a local Node gateway and loads a provider key on that computer. The team has a Supabase project and wants a first authenticated web integration. A Supabase Edge Function can hold the provider credential and authenticate requests through the same project that provides sign-in.

Reuse the teaching-plan validation module in the function and local gateway. In Supabase mode the browser uses the official auth client for session persistence and refresh and sends its access token to the function. The function confirms a signed-in user before accepting a tutoring request. The local server and the Vercel static build expose only the project URL and publishable key. The Node server disables its local tutoring route when configured for Supabase. The static site has browser video playback and leaves the disk-backed library to the Node studio.

A Node function on Vercel could reuse the same validation and verify Supabase accounts. That remains an option if function runtime or deployment requirements change. Running the whole studio on the existing Node server would minimize runtime changes and require operating the hosted service. Supabase keeps auth and the first hosted API together while the team evaluates the lecture storage model.
