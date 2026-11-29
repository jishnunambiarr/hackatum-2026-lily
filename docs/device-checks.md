# Browser checks before a demo

Use a team-owned or synthetic lecture. Record the commit, operating system, browser, actual result and any follow-up issue. Leave outstanding checks marked pending.

| Action | Verify on the demo machine |
| --- | --- |
| Upload an MP4 or WebM, refresh and seek | The lecture remains available and the target frame plays in the intended browser |
| Pause a slide and ask about a visible element with an authorized key | The returned annotation points at that element, including after resizing the player |
| Ask for a diagram and interrupt midway | Captions match the audible step, Stop silences the browser voice and a follow-up can reuse the current board |
| Complete the quiz and resume | Feedback appears, playback continues and the previous context clears |

CI checks the player with synthetic responses. Voice availability, the presenter’s codec and the teaching quality of a live answer need a human check. Any teammate with the target browser can perform the handoff.
