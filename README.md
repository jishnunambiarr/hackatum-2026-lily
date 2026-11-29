# Lily

Lily is a native macOS lecture companion for a video already playing in your browser. Ask a question about a paused frame, review the image, and Lily draws and narrates a short concept map. Follow-up questions can edit the same board.

## Run on this Mac

1. Set `OPENAI_API_KEY` in `.env`. Start Lily.command creates the file and opens it in TextEdit if the key is missing. Use a team-owned key with vision model access. The optional `LILY_MODEL_ID` defaults to `gpt-5.4`.
2. Double-click **Start Lily.command**. Keep its Terminal window open. It starts a loopback gateway and opens Lily. On a fresh checkout it also builds the app. Rebuild with `scripts/build-app.sh` after changing Swift code. Requirements are macOS 14.2+, a Swift compiler with the macOS 14.2+ SDK, and Node 22.9+.
3. Play an authorized lecture in its own browser window, pause it, and click **Find windows** in Lily. Grant Screen Recording permission if macOS prompts, reopen if required, and select the lecture. Enable the session permission checkbox.
4. Type a question or click **Dictate question**. Dictation uses on-device Apple Speech when available. Review the text and click **Ask Lily**. Inspect the entire preview, including browser chrome, then click **Send this frame and question**.
5. Watch each diagram step and its caption while Lily narrates. **Stop** interrupts an explanation. Ask a follow-up to change the current board, or answer the understanding check. **Return to lecture** brings the browser forward. Resume playback there. The Lily menu bar item reopens the companion. **End session** or closing the window clears the teaching session.

## Data flow

Lily captures a single window with ScreenCaptureKit only on request. It rechecks the window identity and title before capture. Each send uses the reviewed image, question, current board and up to six short dialogue entries. A local Node process forwards this to OpenAI. The gateway holds the key, binds to 127.0.0.1:8787 and has no runtime dependencies. App and gateway keep the teaching data in memory. Provider-side retention depends on your OpenAI arrangement. Lecture audio, transcript retrieval, browser playback control and continuous monitoring are outside this MVP. Protected video can appear blank in the preview. Stop and choose another authorized source in that case.

The gateway validates the entire teaching plan, then Swift independently simulates every step before showing any edit. An interrupted turn keeps the last presented scene. Speech completion advances the diagram. The board supports six concepts, eight directed connections, emphasis and label changes. An understanding check is model-generated and its selected answer is graded locally.

## Verification

Run `node --test tests/gateway.test.mjs` for the gateway, and run the following from the project root for native state checks:

```sh
swiftc -parse-as-library leanring-buddy/{CompanionScreenCaptureUtility,TeachingBoard,LectureSession,Dictation}.swift tests/SessionTests.swift -o /tmp/lily-session-tests
/tmp/lily-session-tests
```

For a live check, use an authorized diagram, confirm the preview matches the selected window, ask why one connection matters, interrupt after the first spoken step, and ask Lily to highlight that concept. Try the quiz, then return to the browser and resume manually. Change the selected window and verify that the old board and permission are cleared. Actual video capture, dictation, audible narration and live inference require an interactive session and configured provider.

See LILY_CHANGES.md for attribution and implementation scope.
