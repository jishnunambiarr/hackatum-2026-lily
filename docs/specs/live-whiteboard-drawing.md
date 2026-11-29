# Explain a moment in a university lecture

**Implemented for review.** [Platform and rendering decision](../decisions/003-live-drawing-playback.md).

An instructor uploads a permitted lecture. A learner opens it in the same studio, pauses on a slide and asks a question. Lily points to the slide when the answer refers to a visible detail. For a relationship such as how two concepts connect, she can open a separate whiteboard beneath the player. Both surfaces advance with each explanation step. Private local playback is available as a shortcut.

## Boundaries and failure handling

- The local Node server publishes completed uploads atomically and serves byte ranges for seeking. Uploads are stored on the studio computer. Playback compatibility depends on the browser's video codecs.
- The player samples one video frame on Ask after consent. The gateway holds the key and validates an entire teaching plan before the browser sees it. The [shared fixture](../../tests/fixtures/teaching-plan-v1.json) defines a two-step concept map. An optional mark uses two points normalized to the video frame.
- Each step waits for drawing and speech to finish. A learner can also advance manually. Stop preserves current board elements for follow-ups. Resuming or seeking clears them. Changing the source also clears consent and cancels pending work.
- Unplayable media, a missing key, provider failures, and invalid plans produce recoverable messages. Hosted storage, course accounts, transcription, and drawing over unrelated browser tabs are outside this first slice.

## Acceptance evidence

| Action | Expected result | Reproduce |
| --- | --- | --- |
| Upload a synthetic lecture and refresh | The video stays in the library and plays | Browser upload test and HTTP byte-range test |
| Enter a question before consent | Ask stays disabled and an unauthorized gateway request makes zero provider calls | Browser lecture flow and gateway tests |
| Ask about a visible item, then a relationship | A mark appears over the frame; a diagram opens for the subsequent steps | Browser lecture flow with the shared fixture |
| Switch video during a delayed answer | The old request cannot update the new lecture; consent resets | Browser source-replacement test |
| Interrupt speech and continue studying | Learner can stop, ask a follow-up or resume | Browser interruption test and [device checks](../device-checks.md) |

The implementation order was player and drawing contract, library and gateway, then browser integration and retirement of the native client. All automated checks run without a provider key. A teammate can reproduce a full live turn using their own authorized lecture and key.
