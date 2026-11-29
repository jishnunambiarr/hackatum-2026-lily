# Capture a single lecture window on demand

Historical record. The [browser studio decision](../decisions/003-live-drawing-playback.md) describes the current implementation.

Retrospective on the native MVP.

Students ask questions about a paused browser lecture. Lily needs the visible diagram and the question. Capturing the desktop would also expose unrelated windows, and continuously recording would collect frames between questions.

Lily checks the selected window identity and title, captures one frame, and previews it. The student explicitly sends the reviewed image. The local gateway keeps the model credential out of the app and validates drawing commands before returning a plan.

This adds a confirmation click and depends on macOS capture permission and app signing. Playback remains manual. The gateway consent tests cover refusal to contact the provider. The device checklist covers the actual preview and permission flow.
