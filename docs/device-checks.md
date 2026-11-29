# Device checks before a demo

Use a team-owned lecture or synthetic slide. Pick the rows affected by a change. For a demo release, cover both Mac setups. Record the commit, tester, macOS version, actual result and any follow-up issue in the PR or release issue. Leave untested rows marked pending.

| Setup | Action | Expected observation |
| --- | --- | --- |
| Mac with a fresh installation | Select a lecture window, grant capture access, and relaunch if prompted | The window can be selected and its frame previewed |
| Mac with an existing grant | Quit and reopen the same signed build, then select the lecture | Capture works using the existing permission |
| Either Mac | Pause a synthetic lecture, ask a question, inspect the preview and cancel | The selected window is visible in the preview and the explanation never starts |
| Either Mac with a configured key | Confirm a frame, interrupt narration and ask a follow-up | Narration stops, completed diagram elements persist and the follow-up can edit them |
| Either Mac | Answer the quiz, return to the lecture and end the session | Feedback appears, playback is under browser control and ending clears the board |
