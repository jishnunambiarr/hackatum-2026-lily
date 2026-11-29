# Browser checks before a demo

Use a team-owned or synthetic lecture. Record the commit, operating system, browser, actual result and any follow-up issue. Leave outstanding checks marked pending.

| Action | Verify on the demo machine |
| --- | --- |
| Upload an MP4 or WebM, refresh and seek | The lecture remains available and the target frame plays in the intended browser |
| Pause a slide and ask about a visible element with an authorized key | The returned annotation points at that element, including after resizing the player |
| Ask for a diagram and interrupt midway | Captions match the audible step, Stop silences the browser voice and a follow-up can reuse the current board |
| Complete the quiz and resume | Feedback appears, playback continues and the previous context clears |

CI checks the player with synthetic responses. Voice availability, the presenter’s codec and the teaching quality of a live answer need a human check. Any teammate with the target browser can perform the handoff.

## Issue #6 student interface review

On `feat/student-lecture-library`, automated Chromium checks cover catalog search/course/semester filters; honest demo and no-result states; published recording deep links and reload; keyboard playback, consent, Enter-to-ask and Stop/Resume at 320px, 375px and 1280px; cancellation when leaving a lecture; catalog retry; and hosted sign-in/session restoration/sign-out. Existing server tests retain synthetic upload, byte-range and authorization coverage. Run `npm test` and `npm run test:browser` with no real provider credentials.

Local evidence: 23 server/auth/upload checks and 19 browser scenarios pass; one optional Storage integration check is skipped without a local Supabase stack. The browser suite builds and exercises the static deployment. Desktop catalog/lecture and narrow lecture layouts were visually inspected. See the [feature spec](specs/student-lecture-library.md).

Teammate review remains pending: search for entropy, filter courses/semesters, open a Demo card and verify unavailable playback is clear, then open a published synthetic or team-owned recording. Play/pause, ask with explicit sharing permission, Stop, Resume and return to the library. Confirm caption/whiteboard placement with the drawing work and confirm the preserved role-based professor upload flow and private captioned recordings from main. Check real codecs and audible narration in the intended demo browser; synthetic Chromium checks do not establish either. Student uploads are intentionally absent in the revised scope.

### Lily dictation handoff (pending device check)

On a published synthetic recording in Chrome and Safari, start playback, press Cmd/Ctrl+K (or Record question). Confirm that media/narration pauses, the microphone prompt appears only after activation, and Lily shows listening. Say a question, finish, correct the transcript and explicitly Ask after granting frame sharing. Deny microphone permission once and confirm typed questions remain usable. Start again, then press Escape, switch tabs, or return to the library: the browser microphone indicator should stop and late results must not appear. Check reduced-motion mode, audible narration, and any OS shortcut conflicts. These live checks remain pending; the three new browser scenarios use simulated recognition and no microphone audio.

### Minimal chat revision

Use the floating Lily launcher on desktop and mobile. The initial chat must be empty. Cmd/Ctrl+K should show an animated mic without requiring a published lecture; finish to review the draft or Escape to cancel. On a playable synthetic lecture, send and accept frame sharing; verify Lily's avatar moves during audible narration and stops on Stop/close. The whiteboard should appear when the plan draws a diagram, and the understanding check should appear after the final step. Verify Account remains usable with chat open. Live microphone/narration checks remain pending; automated scenarios use simulated recognition and provider replies.
