# Student lecture library

**Implemented; proposed for team review.** Tracks [issue #6](https://github.com/jishnunambiarr/hackatum-2026-lily/issues/6). Builds on [browser playback](../decisions/003-live-drawing-playback.md), preserves [Supabase tutoring](../decisions/004-supabase-tutoring.md), and proposes [student navigation](../decisions/007-student-library-navigation.md).

## Outcome and scope

A student browses a TUM Live-inspired catalog, filters by semester/course or searches, and opens a dedicated lecture page and can ask Lily through the floating companion. The home page contains no upload/local-file controls or empty player. The user’s revised scope removes uploads from the student experience. Main’s merged professor/admin workflow remains available to permitted signed-in roles; its database and storage policies retain authorization. The existing loopback upload API remains available for local development.

Six clearly labeled demo courses provide original SVG slide illustrations, dates and durations. Demo pages explicitly say the recording is unavailable. Lily can tell the student how to open a playable lecture. They never request media or provider inference. Published records come from `/lectures` locally or the authenticated Supabase lecture catalog, with honest unassigned course/semester and missing-date labels. `/catalog.json` provides the static catalog and future metadata boundary. Non-demo entries may reference a same-origin media path. Account controls retain the Supabase integration.

## Behavior and boundaries

Hash routes (`#/library`, `#/lecture/<id>`) support direct links, reload and browser Back on both the local Node server and static hosting. Search/course/semester filters persist in memory when returning from a lecture. Navigation pauses media, cancels pending teaching and speech, clears the board, and requires fresh consent. Playback sends the existing reviewed consent payload only on Ask Lily; no teaching schema change. Authentication changes still clear teaching state.

Main’s roles, private hosted media, signed URLs, caption tracks and admin tools are preserved. Progress persistence, actual thumbnails and course metadata remain future work. Account changes invalidate pending media opens and remove private lecture cards and playback. The original diagram renderer stays intact to avoid conflicting with drawing work. Catalog thumbnails use original local SVGs, not copied university branding or third-party course images.

## Acceptance and evidence

### Lily character and voice questions

The student panel includes an original pixel-art flower character, idle/listening/thinking/explaining labels, keyboard help, and browser dictation. [Decision 008](../decisions/008-voice-question-dictation.md) records its compatibility and audio-processing boundary. Typed questions remain supported. Dictation appends to the existing draft only when it finishes; students review the text and explicitly send the existing frame/question payload. No background listening, automatic submission, audio storage or new teaching schema.

Passed Chromium checks with simulated speech: shortcuts focus the proper control; speech produces an editable draft without a teaching request; Escape and navigation discard late results; denied/unsupported speech preserves typing. Desktop and mobile mascot/voice layouts were visually inspected. Live microphone accuracy and Safari/Chrome permission behavior require device verification.

The character was generated using the built-in image-generation tool and saved as `worker/web/images/lily.png`. Prompt: “Use case: stylized-concept. Asset type: transparent pixel-art mascot for Lily, a university lecture learning companion. Create one original small friendly violet lily-flower creature with lavender petals framing a cream face, two dark expressive pixel eyes, tiny green leaf arms and feet. Full body centered, compact silhouette, welcoming calm smile, subtle scholarly character without accessories. Crisp chunky pixel art with a limited violet, cream and sage palette, readable at 64px on a charcoal UI. Transparent background. Single character, no text, no border, no scenery, no shadow outside character.” The shipped asset is resized to 256px with alpha preserved.

### Library and playback

- Filter/search across demo courses; no matching lectures yields clear guidance and Reset. Browser test passed.
- Open a demo recording with keyboard; unavailable media and disabled tutoring are explicit. Browser test passed.
- Publish a synthetic local video through the existing API, open from catalog, play/pause, consent, ask, stop/resume at 320px, 375px and desktop. Browser tests passed.
- Leave during pending inference, then return: no stale response, speech or retained consent. Browser regression passed.
- Hosted sign-in, session restoration, tutoring, sign-out and static catalog assets. Existing auth/browser tests adapted and passed.
- `npm test`, `npm run format:check`, `npm run build`, `npm run test:browser`: passed (25 server/auth/upload checks passed, one optional Storage check skipped without a local Supabase stack, 17 browser scenarios; static build exercised by the browser suite).
- Teammate desktop/mobile review, real codecs and audible narration: pending device handoff.

## Implementation and handoff

1. Rebase onto current main; preserve authentication, roles, professor publishing, private storage/captions and static deployment.
2. Replace student upload UI with catalog/filter navigation and honest demo assets.
3. Keep lecture playback and tutoring in an isolated lecture view.
4. Update scenario tests to the student journey; retain server upload coverage.
5. Run checks and prepare one commit and draft PR. A teammate reviews the visible flow and coordinates catalog/role integration with professor-upload work.

## Revised minimal companion interface

Lily is a fixed bottom-corner launcher on every page. Clicking opens an empty non-modal chat with a composer, microphone and send button. Assistant bubbles use the character avatar. When a teaching step needs a drawing, Lily annotates the player or opens the whiteboard inside chat. Next step and the understanding check are visible during teaching, and the native player controls resume the lecture.

Cmd/Ctrl+K starts or finishes browser dictation from any page, including demo lectures. A floating animated microphone indicates recording; Escape cancels. Finishing opens chat with the editable draft. Browser failures appear only when needed. Lily animates while waiting for an answer and while narration plays; Stop/close/navigation cancels requests and speech. Reduced-motion users receive static indicators.

The teaching endpoint requires a playable lecture and an authenticated or locally configured backend. Demo and library questions receive guidance on opening a recording. The first Send asks permission to share frame and conversation context with OpenAI and the validated narration with ElevenLabs when configured. The existing teaching plan carries drawing commands and a quiz. The chat displays step captions and uses the [ElevenLabs playback path](elevenlabs-narration.md). Browser tests exercise empty chat, mobile access, consent, narration, dictation, drawing, quizzes and cancellation.
