# Ask one lecture question on Windows

Historical record. The [browser studio decision](../decisions/003-live-drawing-playback.md) describes the current implementation.

**Draft for team review.** This first slice explores the [proposed Electron client decision](../decisions/002-electron-lecture-client.md).

Today a student uses Lily's [Swift capture utility](https://github.com/jishnunambiarr/hackatum-2026-lily/blob/b947a34/leanring-buddy/CompanionScreenCaptureUtility.swift) to select and preview a lecture window. A Windows teammate can work on the gateway but needs a Mac to try that interaction.

## First slice

On Windows, a learner pauses an authorized lecture in the browser, selects its window, types a question, reviews a still frame, and explicitly sends it. Lily displays the returned steps as a captioned whiteboard. Dictation, narration, installers and claims of Linux support are deferred for this slice.

Keep the API key in the gateway. The Electron renderer displays the preview and board. The main process controls capture and submission through narrowly scoped operations. Reuse the [teaching gateway](../../worker/server.mjs) and the existing version-one drawing contract. Switching sources invalidates the pending preview. If a selected window disappears or its frame is unavailable, show a recoverable error and allow reselection.

## Acceptance and verification

| Learner action | Expected result | Planned evidence |
| --- | --- | --- |
| Preview a synthetic slide, then cancel | No gateway submission occurs | Integration test with a gateway spy |
| Preview window A, then select B | Sending requires a new preview of B | Stale-preview regression test |
| Confirm a preview and question | Gateway receives the reviewed frame and the board renders the returned steps in order | Integration test with the [shared plan](../../tests/fixtures/teaching-plan-v1.json), plus a Windows device check |
| Close the lecture window before capture | Lily reports the unavailable source and offers reselection | Windows device check |

## Implementation sequence

1. Agree on capture, preview and confirmation events. Use the shared plan to develop the board independently of capture.
2. In parallel, implement window selection on a Windows machine and fixture-driven board rendering on any development laptop.
3. Integrate the gateway, exercise the cancellation and source-change cases, then run one authorized live turn on Windows. Record results in the implementation PR.

Before implementation, the team should confirm availability of a Windows test machine and whether typed questions and captions suffice for the first demo.
