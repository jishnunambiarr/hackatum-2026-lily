# Browser dictation for Lily questions

**Proposed.** Extends the [student library spec](../specs/student-lecture-library.md).

Students need a quick way to speak a question while watching. Use the browser's SpeechRecognition API as progressive enhancement: explicit Record or keyboard activation, visible listening status, editable transcript, then the existing consented Ask request. Pause playback and narration before listening. Abort on navigation, identity changes, playback, tab hiding, or Escape; ignore late results. Limit a session to 60 seconds, with a bounded finishing timeout. No raw audio is stored by Lily or sent through its teaching API.

Some browsers send microphone audio to a speech service; explain that beside Record. Recognition is not universally supported and may require a network connection. Unsupported browsers, permission denial and service failures retain typing. This uses the document's English language for the first slice.

Alternatives: MediaRecorder plus a server transcription provider offers broader consistent behavior but needs a new authenticated endpoint, retention policy and provider cost. On-device recognition would reduce external processing but has narrower compatibility and language-pack requirements. Revisit after real-device coverage and multilingual requirements are known. See [MDN SpeechRecognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition).

Keyboard commands apply while the page has focus. Cmd/Ctrl+K toggles recording from any page. Visible controls remain available because operating systems may reserve shortcuts. The mic overlay is the listening indicator; transcript completion opens a plain chat draft. The persistent character toggles chat. Escape cancels recording or closes chat. Sending a first lecture question requests frame/conversation permission at the point of use. No always-visible privacy or instruction panels remain. The browser permission prompt still governs microphone access. Dictation compatibility and cancellation guarantees are unchanged.
