# Sign in and ask Lily through Supabase

**Implemented for review.** [Hosted gateway issue](https://github.com/jishnunambiarr/hackatum-2026-lily/issues/4) · [Architecture decision](../decisions/004-supabase-tutoring.md)

A learner with a provisioned Supabase account signs in using email and password. The composer and recording overlay describe what Lily shares when the learner sends a question. Lily sends the teaching request to a Supabase Edge Function with the learner's access token. The function verifies the identity before calling OpenAI and returns a validated plan. Signing out clears current tutoring context and cancels pending work.

The configured browser receives the project URL and publishable key. The function holds the OpenAI credential. The website keeps its existing local-demo behavior when Supabase configuration is absent. The lecture library remains local to the studio computer. Vercel publishes a static build that plays a video selected in the browser and reaches the same Supabase endpoint. Course roles, hosted media, public registration, analytics and production quotas are subsequent work.

## Acceptance and verification

| Action | Expected result | Evidence |
| --- | --- | --- |
| Sign in on a configured studio and ask about a frame | Sending the question submits the authorized teaching payload with the session's bearer token | Browser auth test against the static build with fake Supabase responses |
| Start dictating with chat closed | The recording overlay shows what sending the question shares before any tutoring request | Browser voice shortcut test |
| Call the function with a missing or rejected token | The response is unauthorized and OpenAI receives zero calls | Edge Function handler tests |
| Call with a verified account and suitable input | The function returns the shared fixture plan. A missing authorization flag or invalid frame produces zero model calls | Edge Function and gateway tests |
| Sign out during an explanation | Lily clears context, cancels playback of the explanation, and disables Ask | Browser auth test |
| Start the demo without Supabase variables | The local workflow remains available | Existing browser suite |

Implement the function and fixture tests first, then connect browser sign-in and run both browser modes. Local automated checks use fake Supabase and OpenAI responses. Live verification is pending. A project owner can run one authorized turn after deploying the function and provisioning a test account.
