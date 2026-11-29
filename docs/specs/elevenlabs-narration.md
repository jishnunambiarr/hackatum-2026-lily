# Voice Lily’s visual explanations with ElevenLabs

**Implemented for review.** [Issue #15](https://github.com/jishnunambiarr/hackatum-2026-lily/issues/15) · [Narration delivery decision](../decisions/006-elevenlabs-narration.md) · [Whiteboard playback](live-whiteboard-drawing.md)

During a hosted tutoring turn, Lily speaks the validated narration for each visual step in a consistent voice. Use Talia, a soft female teaching voice, as the demo default. The existing browser voice covers the loopback demo and hosted deployments without ElevenLabs configuration.

Request and play one clip at a time. The caption appears immediately, and drawing begins when audio starts. Advance after speech and drawing finish. If audio is unavailable, the caption and Next step remain usable. Next, Stop, Resume, seeking, switching lectures and signing out cancel the pending clip or playback.

The browser advertises narration support after consent. The Edge Function returns short-lived authorizations for the exact narrated text in a validated plan. ElevenLabs receives the text for the current clip. The API key stays in Supabase. Streaming partial sentences, multilingual voice presets and learner voice controls are deferred.

## Acceptance checks

| Learner action | Expected result | Evidence |
| --- | --- | --- |
| Ask and let the first clip finish | The matching drawing plays and the next step only starts after the clip ends | Browser test with mocked audio |
| Stop or advance while a clip is loading | Old audio is discarded and cannot restart the explanation | Browser cancellation test |
| Continue after a provider or playback error | The caption and Next step carry the explanation | Browser fallback test |
| Request speech without a valid session or with text outside the issued plan | The voice provider receives no request | Edge Function tests |

Implement the server audio contract first, wire it into browser playback, then test both fallback and cancellation. A live audition on the demo browser follows once the owner adds the ElevenLabs secret and deploys the updated function.
