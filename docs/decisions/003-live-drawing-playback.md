# Host lecture playback and tutoring in the browser

**Proposed for merge.** [Feature spec and verification examples](../specs/live-whiteboard-drawing.md).

The product centers on a university-provided lecture with a tutor attached to its player. The earlier [native capture MVP](001-window-capture.md) and [Electron exploration](002-electron-lecture-client.md) addressed arbitrary external windows. Owning the video element lets Lily sample exactly the displayed media and render annotations in its coordinate system.

The browser owns the video, transient dialogue and drawing state. HTML Canvas 2D renders validated circles, pointers and underlines on the video and a separate node-and-arrow diagram when needed. Each step has narration and bounded visual edits. The player animates strokes, waits for speech completion or learner advancement, and invalidates stale callbacks on interruption. Node validates model output, holds the provider key and serves media. Disk storage and a loopback listener support a single-computer instructor/learner demo.

Keeping native or Electron capture would support third-party windows but would also require desktop permissions, packaging and OS-specific testing. An embedded whiteboard editor would offer freeform learner editing, persistence and collaboration at the cost of an additional interaction model and dependency. The current teaching contract needs only a few controlled primitives. Revisit the renderer if shared editing becomes a requirement. Revisit storage and authorization before offering the library to remote students.
